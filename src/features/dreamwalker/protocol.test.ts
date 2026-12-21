// Run: node src/features/dreamwalker/protocol.test.ts
import assert from 'node:assert/strict';
import { createPublicKey, randomBytes, verify } from 'node:crypto';
import { DEFAULT_RELAY, SseParser, cacheName, fileKind, fromBase64, initialState, isHighRisk, joinTranscript, mountBurst, nextAutoPrompt, openAsks, parsePairing, pcm16ToFloat32, reduce, runEdges, secondsLeft, type DwState, type Incoming } from './protocol.ts';
import { publicKeySpki, secretKeyFrom, signAnswer } from './keys.ts';

const TOKEN = 'abcdefghijklmnopqrstuvwxyz0123456789_-AB';

// ── pairing ──
assert.deepEqual(parsePairing(`https://relay.example.com/#t=${TOKEN}`), { relay: 'https://relay.example.com', token: TOKEN });
assert.deepEqual(parsePairing(`HTTPS://Relay.Example.com:8443/?x=1#t=${TOKEN}`), { relay: 'https://relay.example.com:8443', token: TOKEN });
assert.deepEqual(parsePairing(`  ${TOKEN}  `), { relay: DEFAULT_RELAY, token: TOKEN }); // bare code: default relay
assert.deepEqual(parsePairing(`t=${TOKEN}`), { relay: DEFAULT_RELAY, token: TOKEN });
assert.equal(parsePairing('short'), null); // the relay refuses anything outside TOKEN_RE
assert.equal(parsePairing(`http://evil.example.com/#t=${TOKEN}`), null); // bearer token never over plain http…
assert.deepEqual(parsePairing(`http://192.168.1.5:8787/#t=${TOKEN}`), { relay: 'http://192.168.1.5:8787', token: TOKEN }); // …except LAN
assert.equal(parsePairing('DEMO')?.demo, true);

// ── SSE: split chunks, comments (pings), ids, CRLF ──
const p = new SseParser();
assert.deepEqual(p.feed('retry: 2000\n\n: ping\n\nid: 7\nda'), []);
assert.deepEqual(p.feed('ta: {"type":"reply","text":"hi"}\n\ndata: {"a":1}\r\n\r\n'), [
  { id: '7', data: '{"type":"reply","text":"hi"}' },
  { id: undefined, data: '{"a":1}' },
]);
assert.deepEqual(p.feed('data: line1\ndata: line2\n\n'), [{ id: undefined, data: 'line1\nline2' }]);

// ── reducer ──
const run = (events: Incoming[], s: DwState = initialState()) => events.reduce((st, e) => reduce(st, e, 1000), s);

let s = run([{ type: 'laptop', online: true }]);
assert.equal(s.link, 'online');
s = run([{ type: 'laptop', online: false }], { ...s, agent: 'speaking' });
assert.equal(s.link, 'laptop-offline');
assert.equal(s.agent, 'idle'); // a laptop that left isn't still speaking

// streamed reply chunks join into one bubble until turn-end
s = run([{ type: 'local/you', text: 'open docker' }, { type: 'reply', text: 'Open' }, { type: 'reply', text: 'ing Docker.' }, { type: 'turn-end' }, { type: 'reply', text: 'Done.' }]);
assert.deepEqual(s.messages.map((m) => [m.from, m.text]), [['you', 'open docker'], ['orbi', 'Opening Docker.'], ['orbi', 'Done.']]);

// presence drives the agent state and "needs you"
s = run([{ type: 'presence', presence: { face: 'thinking', label: 'Thinking', caution: true } }]);
assert.deepEqual([s.agent, s.label, s.caution, s.needsYou], ['thinking', 'Thinking', true, false]);
s = run([{ type: 'presence', presence: { face: 'danger', label: 'Needs you: Delete x' } }]);
assert.deepEqual([s.agent, s.needsYou], ['idle', true]);

// confirmations: open → answered here → closed by the laptop; duplicates ignored; closed elsewhere
s = run([
  { type: 'confirm', id: 'c1', summary: 'Delete report.docx', risk: 'high', nonce: 'n1' },
  { type: 'confirm', id: 'c1', summary: 'dup', risk: 'low', nonce: 'n9' },
  { type: 'confirm', id: 'c2', summary: 'Close Chrome', risk: 'medium', nonce: 'n2' },
]);
assert.equal(s.asks.length, 2);
assert.equal(openAsks(s.asks, 1000).length, 2);
assert.equal(openAsks(s.asks, 1000 + 70_000).length, 0); // missed the laptop's close: expires locally
assert.equal(secondsLeft(s.asks[0], 1000 + 15_000), 45);
s = run([{ type: 'local/answered', id: 'c1', mine: 'yes' }, { type: 'confirm-close', id: 'c2', by: 'timeout', summary: '' }], s);
assert.deepEqual(openAsks(s.asks, 1000), []);
assert.equal(s.asks.find((a) => a.id === 'c2')?.closed, 'timeout');
assert.ok(isHighRisk(s.asks[0]) && !isHighRisk(s.asks[1]));

// prompt loop regression: a question is auto-opened once; the mark survives re-renders/remounts (it's in state)
s = run([
  { type: 'confirm', id: 'p1', summary: 'Close Chrome', risk: 'medium', nonce: 'n1' },
  { type: 'confirm', id: 'p2', summary: 'Delete x', risk: 'high', nonce: 'n2' },
]);
assert.equal(nextAutoPrompt(s.asks, 1000)?.id, 'p2'); // newest first
s = run([{ type: 'local/prompted', id: 'p2' }], s);
assert.equal(nextAutoPrompt(s.asks, 1000)?.id, 'p1');
s = run([{ type: 'local/prompted', id: 'p1' }], s);
assert.equal(nextAutoPrompt(s.asks, 1000), undefined); // nothing left to open by itself…
assert.equal(openAsks(s.asks, 1000).length, 2); // …but both still wait for an answer (banner)
const same = run([{ type: 'local/prompted', id: 'p1' }], s);
assert.equal(same, s); // marking again is a no-op: no new state, no re-render
s = run([{ type: 'confirm', id: 'p2', summary: 'dup', risk: 'high', nonce: 'n9' }], s); // a resent confirm doesn't reset the mark
assert.equal(nextAutoPrompt(s.asks, 1000), undefined);

// files Orbi sends: how each opens on the phone, and where it's cached
assert.deepEqual(['shot.PNG', 'photo.jpeg', 'report.pdf', 'notes.md', 'data.csv', 'deck.pptx', 'archive.zip', 'README'].map(fileKind),
  ['image', 'image', 'pdf', 'text', 'text', 'other', 'other', 'other']);
assert.equal(cacheName({ url: '/dl/0123456789abcdef', name: 'My Report: v2.pdf' }), '0123456789abcdef-My_Report_v2.pdf');
assert.equal(cacheName({ url: '/dl/0123456789abcdef', name: '../../etc/passwd' }), '0123456789abcdef-.._.._etc_passwd'); // no path escape
assert.equal(cacheName({ url: 'https://evil/x', name: 'a.png' }), 'file-a.png');

// chat grouping: runs of the same sender; files and notes never join a run
const edges = runEdges(['you', 'you', 'orbi', 'orbi', 'orbi', 'file', 'file', 'event', 'you'].map((from) => ({ from })) as { from: 'you' | 'orbi' | 'file' | 'event' }[]);
assert.deepEqual(edges.map((e) => `${+e.first}${+e.last}`), ['10', '01', '10', '00', '01', '11', '11', '11', '11']);
assert.deepEqual(runEdges([]), []);

// remount-loop detector used by the dev logging: 3 mounts of one screen within 5 s
const mounts = new Map<string, number[]>();
assert.equal(mountBurst(mounts, 'confirm:p1', 0), false);
assert.equal(mountBurst(mounts, 'confirm:p1', 1000), false);
assert.equal(mountBurst(mounts, 'confirm:p1', 2000), true);
assert.equal(mountBurst(mounts, 'confirm:p1', 9000), false); // old mounts age out
assert.equal(mountBurst(mounts, 'chat', 2000), false); // per screen

// files: only the relay's download path is accepted
s = run([{ type: 'file-ready', name: 'shot.png', size: 2048, url: '/dl/0123456789abcdef' }, { type: 'file-ready', name: 'x', url: 'https://evil/x' }]);
assert.equal(s.messages.length, 1);
assert.deepEqual(s.messages[0].file, { name: 'shot.png', size: 2048, url: '/dl/0123456789abcdef' });

// screen: asking → on → off; a refusal while asking is "denied"; a late "on" after we stopped is ignored
s = run([{ type: 'local/screen', screen: 'asking' }, { type: 'screen', state: 'asking' }, { type: 'screen', state: 'on' }]);
assert.equal(s.screen, 'live');
assert.equal(run([{ type: 'screen', state: 'off', msg: 'Live view stopped.' }], s).screen, 'ended');
assert.equal(run([{ type: 'local/screen', screen: 'asking' }, { type: 'screen', state: 'off', msg: 'Live view was not allowed.' }]).screen, 'denied');
assert.equal(run([{ type: 'local/screen', screen: 'off' }, { type: 'screen', state: 'on' }]).screen, 'off');

// revoked (code reset on the laptop) sends the phone back to pairing; notes from the laptop show
s = run([{ type: 'revoked' }]);
assert.deepEqual([s.link, s.revoked], ['unpaired', true]);
assert.equal(run([{ type: 'event', msg: 'saved a.pdf in Downloads on the laptop' }]).messages[0].from, 'event');
assert.equal(run([{ type: 'audio', b64: 'AAAA' }]).messages.length, 0);

// ── approval signatures verify exactly as the laptop checks them (phoneBridge.confirmReply) ──
const sk = secretKeyFrom(new Uint8Array(randomBytes(32)));
assert.ok(sk);
const key = createPublicKey({ key: Buffer.from(publicKeySpki(sk), 'base64'), format: 'der', type: 'spki' });
for (const approve of [true, false]) {
  const sig = Buffer.from(signAnswer(sk, 'c1', approve, 'n1'), 'base64');
  assert.equal(sig.length, 64);
  assert.ok(verify('sha256', Buffer.from(`c1:${approve ? 'yes' : 'no'}:n1`), { key, dsaEncoding: 'ieee-p1363' }, sig));
  assert.ok(!verify('sha256', Buffer.from(`c1:${approve ? 'no' : 'yes'}:n1`), { key, dsaEncoding: 'ieee-p1363' }, sig)); // can't flip the answer
}
assert.equal(secretKeyFrom(new Uint8Array(32)), null); // zero is not a valid key

// ── Orbi's voice: 24 kHz Int16 LE PCM, base64, as phoneBridge.sendAudio sends it ──
const pcm = Buffer.alloc(9); // 4 samples + a stray byte
pcm.writeInt16LE(0, 0); pcm.writeInt16LE(16384, 2); pcm.writeInt16LE(-32768, 4); pcm.writeInt16LE(32767, 6);
const bytes = fromBase64(pcm.toString('base64'));
assert.deepEqual([...bytes], [...pcm]);
assert.deepEqual([...pcm16ToFloat32(bytes)], [0, 0.5, -1, 32767 / 32768]);
assert.equal(pcm16ToFloat32(new Uint8Array(1)).length, 0);

// ── hold-to-talk transcript: Android finals arrive in segments, interim text trails ──
assert.equal(joinTranscript(['open docker', ' and vs code '], 'then'), 'open docker and vs code then');
assert.equal(joinTranscript([], '  '), '');

console.log('dreamwalker protocol: ok');
