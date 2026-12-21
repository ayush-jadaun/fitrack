// The Dreamwalker phone-remote protocol, as the laptop (main/phoneBridge.ts) and relay (relay/server.ts) speak it.
// Pure: no React Native imports, so it runs under Node in protocol.test.ts.
//
// Laptop -> phone: server-sent events on GET /events (Bearer token). Phone -> laptop: POST /command {text},
// /confirm-reply {id, approve, sig}, /register-key {key}, /stop {}, /screen {op…}, /upload?name=, GET /frame?after=n.

export const DEFAULT_RELAY = 'https://40-80-83-75.sslip.io';
export const TOKEN_RE = /^[A-Za-z0-9_-]{32,128}$/; // same rule as the relay: anything else is refused there
export const DEMO_CODE = 'demo';
export const MAX_UPLOAD = 25 * 1024 * 1024;
export const ASK_TIMEOUT_MS = 60_000; // the laptop treats silence as "no" after this

export type Pairing = { relay: string; token: string; demo?: boolean };

/** QR content is `<relay>/#t=<token>`; people may also paste the link, `t=<token>`, or the bare token. */
export function parsePairing(input: string, fallbackRelay = DEFAULT_RELAY): Pairing | null {
  const s = input.trim();
  if (s.toLowerCase() === DEMO_CODE) return { relay: 'demo', token: DEMO_CODE, demo: true };
  const m = /(?:^|[#?&])t=([A-Za-z0-9_-]+)/.exec(s);
  const token = m ? m[1] : s;
  if (!TOKEN_RE.test(token)) return null;
  const origin = /^(https?:\/\/[^/?#\s]+)/i.exec(s)?.[1].toLowerCase();
  const relay = origin ?? fallbackRelay;
  // The token is a bearer secret: only send it over HTTPS (plain http only to a machine on this network).
  if (!/^https:\/\//.test(relay) && !/^http:\/\/(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(relay)) return null;
  return { relay, token };
}

/** Incremental server-sent-events parser (the subset the relay uses: data, id, comments). */
export class SseParser {
  private buf = '';
  feed(chunk: string): { id?: string; data: string }[] {
    this.buf += chunk.replace(/\r/g, '');
    const out: { id?: string; data: string }[] = [];
    let end: number;
    while ((end = this.buf.indexOf('\n\n')) >= 0) {
      const block = this.buf.slice(0, end);
      this.buf = this.buf.slice(end + 2);
      let id: string | undefined;
      const data: string[] = [];
      for (const line of block.split('\n')) {
        if (!line || line.startsWith(':')) continue; // comment = the relay's keep-alive ping
        const i = line.indexOf(':');
        const field = i < 0 ? line : line.slice(0, i);
        let v = i < 0 ? '' : line.slice(i + 1);
        if (v.startsWith(' ')) v = v.slice(1);
        if (field === 'data') data.push(v);
        else if (field === 'id') id = v;
      }
      if (data.length || id !== undefined) out.push({ id, data: data.join('\n') });
    }
    return out;
  }
}

// ── State ────────────────────────────────────────────────────────────────────────────────────────────

/** relay unreachable = offline; relay fine but the laptop isn't connected to it = laptop-offline. */
export type Link = 'restoring' | 'unpaired' | 'connecting' | 'online' | 'laptop-offline' | 'offline' | 'bad-code';
export type Agent = 'idle' | 'listening' | 'thinking' | 'speaking' | 'acting';
export type ScreenState = 'off' | 'asking' | 'live' | 'denied' | 'ended';
export type Msg = {
  id: string; from: 'you' | 'orbi' | 'event' | 'file'; text: string; at: number;
  failed?: boolean; file?: { name: string; size?: number; url: string };
};
export type Ask = {
  id: string; summary: string; risk: string; nonce: string; at: number;
  mine?: 'yes' | 'no'; // what this phone answered (sent, waiting for the laptop to close it)
  prompted?: boolean; // the full-screen prompt was opened for it once; never auto-open it again
  closed?: 'phone' | 'laptop' | 'timeout';
};
export type DwState = {
  link: Link; agent: Agent; label: string; caution: boolean; needsYou: boolean;
  messages: Msg[]; asks: Ask[]; replyId: string | null;
  screen: ScreenState; screenMsg: string | null; revoked: boolean;
};

export const initialState = (): DwState => ({
  link: 'restoring', agent: 'idle', label: '', caution: false, needsYou: false,
  messages: [], asks: [], replyId: null, screen: 'off', screenMsg: null, revoked: false,
});

const MAX_MESSAGES = 300;
let seq = 0;
export const newId = (p = 'm') => `${p}${Date.now().toString(36)}${(seq++).toString(36)}`;

const FACE_AGENT: Record<string, Agent> = { listening: 'listening', thinking: 'thinking', speaking: 'speaking', acting: 'acting' };
const str = (v: unknown, max = 4000) => (typeof v === 'string' ? v.slice(0, max) : '');
const push = (s: DwState, m: Msg): Msg[] => [...s.messages, m].slice(-MAX_MESSAGES);

/** Anything the relay sends, plus local actions (type starts with "local/"). Unknown types with a `msg` show as a note. */
export type Incoming = { type?: unknown; [k: string]: unknown };

export function reduce(s: DwState, m: Incoming, now = Date.now()): DwState {
  switch (m.type) {
    case 'laptop':
      return { ...s, link: m.online === true ? 'online' : 'laptop-offline', ...(m.online === true ? {} : { agent: 'idle', replyId: null }) };
    case 'presence': {
      const p = (typeof m.presence === 'object' && m.presence !== null ? m.presence : {}) as Record<string, unknown>;
      const face = str(p.face, 40);
      return { ...s, agent: FACE_AGENT[face] ?? 'idle', label: str(p.label, 300), caution: p.caution === true, needsYou: face === 'confirm' || face === 'danger' };
    }
    case 'reply': {
      const text = str(m.text);
      if (!text) return s;
      if (s.replyId && s.messages.some((x) => x.id === s.replyId)) {
        return { ...s, messages: s.messages.map((x) => (x.id === s.replyId ? { ...x, text: (x.text + text).slice(-20_000) } : x)) };
      }
      const id = newId('r');
      return { ...s, replyId: id, messages: push(s, { id, from: 'orbi', text, at: now }) };
    }
    case 'turn-end':
      return { ...s, replyId: null };
    case 'file-ready': {
      const url = str(m.url, 200);
      if (!/^\/dl\/[a-f0-9]{8,32}$/.test(url)) return s; // only the relay's own download path
      const name = str(m.name, 160) || 'file';
      return { ...s, replyId: null, messages: push(s, { id: newId('f'), from: 'file', text: name, at: now, file: { name, url, size: typeof m.size === 'number' ? m.size : undefined } }) };
    }
    case 'confirm': {
      const id = str(m.id, 64);
      if (!id || s.asks.some((a) => a.id === id)) return s;
      return { ...s, replyId: null, asks: [...s.asks, { id, summary: str(m.summary, 1000) || 'an action', risk: str(m.risk, 40), nonce: str(m.nonce, 128), at: now }].slice(-50) };
    }
    case 'confirm-close': {
      const by = m.by === 'phone' || m.by === 'laptop' || m.by === 'timeout' ? m.by : 'laptop';
      return { ...s, asks: s.asks.map((a) => (a.id === m.id && !a.closed ? { ...a, closed: by } : a)) };
    }
    case 'screen': {
      const msg = str(m.msg, 300) || null;
      if (m.state === 'asking') return { ...s, screen: 'asking', screenMsg: msg };
      if (m.state === 'on') return { ...s, screen: s.screen === 'off' || s.screen === 'ended' || s.screen === 'denied' ? s.screen : 'live', screenMsg: null };
      // off: a refusal while asking, or the end of a session; ignore if this phone already closed it
      if (s.screen === 'off' || s.screen === 'ended' || s.screen === 'denied') return s;
      return { ...s, screen: s.screen === 'asking' && /not allowed/i.test(msg ?? '') ? 'denied' : 'ended', screenMsg: msg };
    }
    case 'revoked':
      return { ...s, link: 'unpaired', revoked: true, agent: 'idle', replyId: null };
    case 'audio':
    case 'audio-stop':
      return s; // played (or not) by the store
    // ── local ──
    case 'local/link':
      return { ...s, link: m.link as Link, ...(m.link === 'online' ? {} : { agent: 'idle' as Agent }) };
    case 'local/you':
      return { ...s, replyId: null, messages: push(s, { id: str(m.id, 64) || newId('y'), from: 'you', text: str(m.text, 2000), at: now }) };
    case 'local/failed':
      return { ...s, messages: s.messages.map((x) => (x.id === m.id ? { ...x, failed: true } : x)) };
    case 'local/note':
      return { ...s, messages: push(s, { id: newId('e'), from: 'event', text: str(m.text, 500), at: now }) };
    case 'local/answered':
      return { ...s, asks: s.asks.map((a) => (a.id === m.id ? { ...a, mine: m.mine as Ask['mine'] } : a)) };
    case 'local/prompted':
      return s.asks.some((a) => a.id === m.id && !a.prompted) ? { ...s, asks: s.asks.map((a) => (a.id === m.id ? { ...a, prompted: true } : a)) } : s;
    case 'local/screen':
      return { ...s, screen: m.screen as ScreenState, screenMsg: null };
    case 'local/reset':
      return { ...initialState(), link: m.link as Link };
    default: {
      const msg = str(m.msg, 500);
      return msg ? { ...s, messages: push(s, { id: newId('e'), from: 'event', text: msg, at: now }) } : s;
    }
  }
}

/** Questions still waiting for this phone: not closed, not answered here, not past the laptop's timeout
 *  (a phone that was offline when the laptop closed one never hears about it). */
export const openAsks = (asks: Ask[], now = Date.now()) => asks.filter((a) => !a.closed && !a.mine && now - a.at < ASK_TIMEOUT_MS + 5000);
/** The one question the chat should open full-screen by itself: the newest open one not opened before. The mark
 *  lives in the store, not a component ref, so a remounted chat or prompt can't open the same question again. */
export const nextAutoPrompt = (asks: Ask[], now = Date.now()) => openAsks(asks, now).filter((a) => !a.prompted).at(-1);

/** Chat grouping: consecutive messages from the same sender form a run. For each message (chronological order):
 *  `first` starts a run (extra space above), `last` ends it (pointed corner + time). Files and notes stand alone. */
export function runEdges(msgs: Pick<Msg, 'from'>[]): { first: boolean; last: boolean }[] {
  const joins = (a?: Pick<Msg, 'from'>, b?: Pick<Msg, 'from'>) => !!a && !!b && a.from === b.from && (a.from === 'you' || a.from === 'orbi');
  return msgs.map((m, i) => ({ first: !joins(msgs[i - 1], m), last: !joins(m, msgs[i + 1]) }));
}

/** Loop detector for screen mounts: true once a key has mounted `limit` times within `windowMs`. */
export function mountBurst(log: Map<string, number[]>, key: string, now = Date.now(), limit = 3, windowMs = 5000): boolean {
  const recent = (log.get(key) ?? []).filter((t) => now - t < windowMs);
  recent.push(now);
  log.set(key, recent);
  return recent.length >= limit;
}

export const secondsLeft =(a: Ask, now = Date.now()) => Math.max(0, Math.ceil((a.at + ASK_TIMEOUT_MS - now) / 1000));
export const isHighRisk = (a: Pick<Ask, 'risk'>) => /high|danger|irrevers/i.test(a.risk);
export const answerText = (id: string, approve: boolean, nonce: string) => `${id}:${approve ? 'yes' : 'no'}:${nonce}`;

// ── files Orbi sends ─────────────────────────────────────────────────────────────────────────────────
export type FileKind = 'image' | 'pdf' | 'text' | 'other';
const IMAGE = new Set(['png', 'jpg', 'jpeg', 'gif', 'webp', 'heic', 'heif', 'bmp']);
const TEXT = new Set(['txt', 'md', 'csv', 'tsv', 'json', 'log', 'xml', 'yaml', 'yml', 'ini', 'toml', 'ts', 'tsx', 'js', 'jsx', 'py', 'html', 'css', 'sh', 'sql']);

/** How the phone shows a file, from its extension (the relay doesn't send a type with file-ready). */
export function fileKind(name: string): FileKind {
  const ext = /\.([a-z0-9]+)$/i.exec(name)?.[1]?.toLowerCase() ?? '';
  return IMAGE.has(ext) ? 'image' : ext === 'pdf' ? 'pdf' : TEXT.has(ext) ? 'text' : 'other';
}

/** Cache file name: keyed by the relay's download id, so the same file isn't downloaded again after a reload. */
export function cacheName(file: { url: string; name: string }): string {
  const id = /^\/dl\/([a-f0-9]{8,32})$/.exec(file.url)?.[1] ?? 'file';
  return `${id}-${file.name.replace(/[\\/:*?"<>|\s]+/g, '_').slice(-120)}`;
}

export const SCREEN_KEYS =['enter', 'backspace', 'escape', 'tab'] as const;
export type ScreenOp =
  | { op: 'start' | 'beat' | 'stop' }
  | { op: 'click'; x: number; y: number; right: boolean }
  | { op: 'type'; text: string }
  | { op: 'key'; key: (typeof SCREEN_KEYS)[number] };

export const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

export function fmtSize(n?: number): string {
  if (!n) return '';
  return n > 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`;
}

// ── bytes ────────────────────────────────────────────────────────────────────────────────────────────
export function toBase64(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
export function fromBase64(b64: string): Uint8Array<ArrayBuffer> {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** Orbi's voice: little-endian Int16 mono PCM (24 kHz) -> Float32 samples in [-1, 1). A trailing odd byte is dropped. */
export const PCM_RATE = 24_000;
export function pcm16ToFloat32(bytes: Uint8Array): Float32Array<ArrayBuffer> {
  const n = bytes.length >> 1;
  const out = new Float32Array(n);
  for (let i = 0, j = 0; j < n; i += 2, j++) {
    const v = bytes[i] | (bytes[i + 1] << 8);
    out[j] = (v > 32767 ? v - 65536 : v) / 32768;
  }
  return out;
}

/** Speech recognition: Android sends each final segment separately, iOS one final; interim text trails. */
export const joinTranscript = (finals: string[], interim = '') => [...finals, interim].map((t) => t.trim()).filter(Boolean).join(' ');

export const toHex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
export function fromHex(h: string): Uint8Array {
  const out = new Uint8Array(h.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(h.slice(i * 2, i * 2 + 2), 16);
  return out;
}
