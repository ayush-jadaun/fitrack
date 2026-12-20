// Relay client: the phone side of relay/server.ts. Server-sent events in over expo/fetch's streaming body
// (React Native has no EventSource), JSON POSTs out. The token goes in the Authorization header, never a URL.
import { fetch } from 'expo/fetch';
import { MAX_UPLOAD, SseParser, type Incoming, type Link, type Pairing, type ScreenOp } from './protocol';

export type RelayHandlers = { onMessage(m: Incoming): void; onLink(l: Link): void };

export interface RelayClient {
  start(): void;
  stop(): void;
  /** App came back to the foreground: reconnect now instead of waiting out the backoff. */
  kick(): void;
  post(path: '/command' | '/confirm-reply' | '/register-key' | '/stop' | '/screen', body: object): Promise<void>;
  ping(): Promise<{ laptop: boolean; unknown: boolean } | null>;
  /** Newest live-view JPEG after frame n, or null (204: nothing new). */
  frame(after: number): Promise<{ n: number; bytes: Uint8Array } | null>;
  download(path: string): Promise<Uint8Array>;
  upload(name: string, data: Uint8Array<ArrayBuffer>): Promise<string>;
}

const WATCHDOG_MS = 45_000; // the relay pings every 15 s: silence this long = a dead stream (sleep, network change)

export function createRelay(p: Pairing, h: RelayHandlers): RelayClient {
  const base = p.relay.replace(/\/+$/, '');
  const auth = { authorization: `Bearer ${p.token}` };
  let stopped = true;
  let lastId = ''; // so a reconnect only gets what it missed (the relay honours Last-Event-ID)
  let current: AbortController | null = null;
  let wake: (() => void) | null = null;
  let backoff = 1000;

  const sleep = (ms: number) => new Promise<void>((r) => { const t = setTimeout(r, ms); wake = () => { clearTimeout(t); r(); }; });

  async function errorOf(res: { status: number; json(): Promise<unknown> }): Promise<Error> {
    const j = (await res.json().catch(() => ({}))) as { error?: string };
    if (res.status === 401) h.onLink('bad-code');
    if (res.status === 503 && /offline/i.test(j.error ?? '')) h.onLink('laptop-offline');
    return new Error(j.error || `The relay answered ${res.status}.`);
  }

  async function loop() {
    while (!stopped) {
      const ac = new AbortController();
      current = ac;
      let lastData = Date.now();
      const watchdog = setInterval(() => { if (Date.now() - lastData > WATCHDOG_MS) ac.abort(); }, 5000);
      try {
        h.onLink('connecting');
        const res = await fetch(`${base}/events`, {
          headers: { ...auth, accept: 'text/event-stream', ...(lastId ? { 'last-event-id': lastId } : {}) },
          signal: ac.signal,
        });
        if (res.status === 401) { h.onLink('bad-code'); stopped = true; break; }
        if (!res.ok || !res.body) throw new Error(`relay ${res.status}`);
        backoff = 1000;
        const reader = res.body.getReader();
        const dec = new TextDecoder();
        const sse = new SseParser();
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          lastData = Date.now();
          for (const e of sse.feed(dec.decode(value, { stream: true }))) {
            if (e.id) lastId = e.id;
            if (!e.data) continue;
            try { h.onMessage(JSON.parse(e.data) as Incoming); } catch { /* not JSON: ignore */ }
          }
        }
      } catch {
        /* network error, abort, or watchdog: retry below */
      } finally {
        clearInterval(watchdog);
        current = null;
      }
      if (stopped) break;
      h.onLink('offline');
      await sleep(backoff);
      backoff = Math.min(backoff * 2, 10_000);
    }
  }

  return {
    start() { if (!stopped) return; stopped = false; void loop(); },
    stop() { stopped = true; current?.abort(); wake?.(); },
    kick() { backoff = 1000; wake?.(); },
    async post(path, body) {
      const res = await fetch(`${base}${path}`, { method: 'POST', headers: { ...auth, 'content-type': 'application/json' }, body: JSON.stringify(body) });
      if (!res.ok) throw await errorOf(res);
    },
    async ping() {
      try {
        const res = await fetch(`${base}/ping`, { headers: auth });
        if (res.status === 401) { h.onLink('bad-code'); return null; }
        const j = (await res.json()) as { laptop?: boolean; unknown?: boolean };
        return { laptop: j.laptop === true, unknown: j.unknown === true };
      } catch { return null; }
    },
    async frame(after) {
      const res = await fetch(`${base}/frame?after=${after}`, { headers: auth });
      if (res.status !== 200) return null;
      return { n: Number(res.headers.get('x-frame')) || after, bytes: await res.bytes() };
    },
    async download(path) {
      const res = await fetch(`${base}${path}`, { headers: auth });
      if (!res.ok) throw await errorOf(res);
      return res.bytes();
    },
    async upload(name, data) {
      if (data.length > MAX_UPLOAD) throw new Error(`${name} is over 25 MB.`);
      const res = await fetch(`${base}/upload?name=${encodeURIComponent(name.slice(0, 160))}`, {
        method: 'POST', headers: { ...auth, 'content-type': 'application/octet-stream' }, body: data,
      });
      const j = (await res.json().catch(() => ({}))) as { ok?: boolean; saved?: string; error?: string };
      if (!res.ok || j.ok === false) throw new Error(j.error || `The relay answered ${res.status}.`);
      return j.saved ?? name;
    },
  };
}

/**
 * Demo laptop (pairing code "demo"): speaks the same protocol so every screen works with no laptop or relay.
 * Commands with delete/send/close/lock/shut down/install ask for confirmation; "screen" gives a live view of a
 * generated frame; nothing leaves the phone.
 */
export function createDemoRelay(h: RelayHandlers): RelayClient {
  const later = (ms: number, f: () => void) => setTimeout(f, ms);
  const emit = (m: Incoming) => h.onMessage(m);
  const face = (f: string, label = '') => emit({ type: 'presence', presence: { face: f, label, caution: false } });
  const open = new Map<string, string>();
  let screen: 'off' | 'asking' | 'on' = 'off';
  let n = 0;
  const say = (text: string) => {
    face('speaking', 'Speaking');
    text.split(/(?<= )/).forEach((w, i) => later(60 * i, () => emit({ type: 'reply', text: w }))); // streamed, like the real thing
    later(60 * text.split(' ').length + 300, () => { emit({ type: 'turn-end' }); face('idle', 'Ready'); });
  };
  return {
    start() { h.onLink('connecting'); later(400, () => { emit({ type: 'laptop', online: true }); face('idle', 'Ready'); }); },
    stop() {},
    kick() {},
    async post(path, body) {
      const b = body as Record<string, unknown>;
      if (path === '/command') {
        const text = String(b.text ?? '');
        face('thinking', 'Thinking');
        later(600, () => {
          if (/\b(delete|remove|send|close|shut ?down|lock|install)\b/i.test(text)) {
            const id = `d${++n}`;
            open.set(id, text);
            face(/delete|shut/i.test(text) ? 'danger' : 'confirm', `Needs you: ${text}`);
            emit({ type: 'confirm', id, summary: text, risk: /delete|shut/i.test(text) ? 'high' : 'medium', nonce: `nonce${n}` });
            later(60_000, () => { if (open.delete(id)) { emit({ type: 'confirm-close', id, summary: text, by: 'timeout' }); say('No answer, so I didn’t do it.'); } });
            return;
          }
          face('acting', `Working on it: ${text}`);
          later(900, () => say(`Done: ${text}.`));
        });
      }
      if (path === '/confirm-reply') {
        const id = String(b.id), text = open.get(id);
        if (!text || typeof b.sig !== 'string') return;
        open.delete(id);
        emit({ type: 'confirm-close', id, summary: text, by: 'phone' });
        if (b.approve) { face('acting', `Working on it: ${text}`); later(900, () => say(`Done: ${text}.`)); } else say('Okay, I won’t.');
      }
      if (path === '/stop') { emit({ type: 'turn-end' }); face('idle', 'Ready'); }
      if (path === '/screen') {
        if (b.op === 'start' && screen === 'off') { screen = 'asking'; emit({ type: 'screen', state: 'asking', msg: 'Waiting for a yes on the laptop…' }); later(1200, () => { if (screen === 'asking') { screen = 'on'; emit({ type: 'screen', state: 'on' }); } }); }
        if (b.op === 'stop' && screen !== 'off') { screen = 'off'; emit({ type: 'screen', state: 'off', msg: 'Live view stopped.' }); }
        if (b.op === 'click' || b.op === 'type' || b.op === 'key') emit({ type: 'event', msg: `demo laptop got ${b.op === 'click' ? `${b.right ? 'right ' : ''}click at ${Math.round(Number(b.x) * 100)}%, ${Math.round(Number(b.y) * 100)}%` : b.op === 'type' ? 'some text' : `the ${String(b.key)} key`}` });
      }
    },
    async ping() { return { laptop: true, unknown: false }; },
    async frame() { return null; }, // the screen shows its "waiting for the first frame" state
    async download() { throw new Error('The demo laptop has no files.'); },
    async upload(name) { emit({ type: 'event', msg: `saved ${name} in Downloads on the laptop` }); return name; },
  };
}

export type { ScreenOp };
