import { AppState } from 'react-native';
import { create } from 'zustand';
import * as SecureStore from 'expo-secure-store';
import * as Speech from 'expo-speech';
import * as Crypto from 'expo-crypto';
import * as Sharing from 'expo-sharing';
import * as DocumentPicker from 'expo-document-picker';
import { File, Paths } from 'expo-file-system';
import { MAX_UPLOAD, cacheName, fileKind, fmtSize, fromHex, initialState, newId, parsePairing, reduce, toBase64, toHex, type Ask, type DwState, type Incoming, type Pairing, type ScreenOp } from './protocol';
import { publicKeySpki, secretKeyFrom, signAnswer } from './keys';
import { createDemoRelay, createRelay, type RelayClient } from './relay';
import { playChunk, stopVoice } from './voicePlayer';

export type { Agent, Ask, Link, Msg, ScreenState } from './protocol';
export { fileKind, isHighRisk, nextAutoPrompt, openAsks, secondsLeft } from './protocol';
export type { FileKind } from './protocol';

const PAIR_KEY = 'dreamwalker.pairing'; // {relay, token}: the token is a secret, so keychain/keystore only
const DEVICE_KEY = 'dreamwalker.deviceKey'; // this phone's approval key; never leaves the device
const SECURE = { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY };

type Extra = { pairing: Pairing | null; voiceOut: boolean; frame: string | null; uploading: boolean };
export type DwFile = { url: string; name: string };
type Actions = {
  restore(): Promise<void>;
  /** Returns an error to show, or null when it started connecting. */
  pair(input: string): Promise<string | null>;
  forget(): Promise<void>;
  send(text: string): void;
  answer(askId: string, approve: boolean): Promise<void>;
  /** The full-screen prompt was shown for this question: the chat must not open it again by itself. */
  markPrompted(askId: string): void;
  stop(): void;
  /** Silence the phone only (e.g. before listening); the laptop keeps going. */
  hush(): void;
  setVoiceOut(on: boolean): void;
  screenStart(): void;
  screenStop(): void;
  screenInput(op: Extract<ScreenOp, { op: 'click' | 'type' | 'key' }>): void;
  sendFile(): Promise<void>;
  /** A file Orbi sent, as a local file uri (downloaded once, then cached by its relay id). Rejects if it expired. */
  fetchFile(file: DwFile): Promise<string>;
  /** Save or share it with the system share sheet. */
  shareFile(file: DwFile): Promise<void>;
};
export type DwStore = DwState & Extra & Actions;

let relay: RelayClient | null = null;
let registered = false; // approval key sent on this connection
let screenGen = 0;
let beat: ReturnType<typeof setInterval> | null = null;
let skCache: Uint8Array | null = null;
const downloads = new Map<string, Promise<string>>(); // in-flight file downloads, by local uri
let heardAudio = false; // this turn's voice came as PCM, so don't also read it out
const hush = () => { stopVoice(); Speech.stop(); };

async function deviceKey(): Promise<Uint8Array> {
  if (skCache) return skCache;
  const saved = await SecureStore.getItemAsync(DEVICE_KEY, SECURE);
  if (saved && /^[0-9a-f]{64}$/.test(saved)) return (skCache = fromHex(saved));
  let sk: Uint8Array | null = null;
  while (!sk) sk = secretKeyFrom(Crypto.getRandomBytes(32));
  await SecureStore.setItemAsync(DEVICE_KEY, toHex(sk), SECURE);
  return (skCache = sk);
}

export const useDw = create<DwStore>()((set, get) => {
  const note = (text: string) => dispatch({ type: 'local/note', text });

  function dispatch(m: Incoming) {
    const before = get();
    set((s) => reduce(s, m));
    const after = get();

    if (after.link !== 'online') registered = false;
    if (m.type === 'laptop' && m.online === true && !registered) {
      registered = true;
      deviceKey().then((sk) => relay?.post('/register-key', { key: publicKeySpki(sk) })).catch(() => { registered = false; });
    }
    // Orbi's own voice arrives as 24 kHz PCM chunks. Played as they come when this build has the audio module;
    // a turn that brought no audio we could play (text-only, or an older build) is read out with the system voice.
    if (m.type === 'audio' && after.voiceOut && typeof m.b64 === 'string' && playChunk(m.b64)) heardAudio = true;
    if (m.type === 'turn-end') {
      const text = before.replyId ? before.messages.find((x) => x.id === before.replyId)?.text : undefined;
      if (text && after.voiceOut && !heardAudio) Speech.speak(text);
      heardAudio = false;
    }
    if (m.type === 'audio-stop') { stopVoice(); Speech.stop(); }
    if (after.screen !== 'asking' && after.screen !== 'live') stopScreenLoops();
    if (m.type === 'revoked') {
      relay?.stop();
      void SecureStore.deleteItemAsync(PAIR_KEY, SECURE);
      set({ pairing: null });
    }
    if (m.type === 'local/link' && m.link === 'bad-code') relay?.stop();
  }

  const handlers = { onMessage: dispatch, onLink: (link: string) => dispatch({ type: 'local/link', link }) };

  function connect(p: Pairing) {
    relay?.stop();
    stopScreenLoops();
    registered = false;
    set({ pairing: p, frame: null });
    dispatch({ type: 'local/reset', link: 'connecting' });
    relay = p.demo ? createDemoRelay(handlers) : createRelay(p, handlers);
    relay.start();
    // A code no laptop has used lately is probably an old one (the laptop's code was reset).
    setTimeout(() => {
      relay?.ping().then((r) => { if (r?.unknown) note('No laptop has used this pairing code lately. If Orbi is running, scan the QR code on the laptop again.'); });
    }, 1500);
  }

  function stopScreenLoops() {
    screenGen++;
    if (beat) clearInterval(beat);
    beat = null;
    if (get().frame) set({ frame: null });
  }

  async function pollFrames(gen: number) {
    let after = 0;
    for (;;) {
      if (gen !== screenGen || !relay) return; // stopped, restarted, or forgotten while we waited
      let got = false;
      try {
        const f = await relay.frame(after);
        if (f && gen === screenGen) { after = f.n; got = true; set({ frame: `data:image/jpeg;base64,${toBase64(f.bytes)}` }); }
      } catch { /* a dropped request: try again */ }
      await new Promise((r) => setTimeout(r, got ? 150 : 400)); // ~3 fps at most, like the laptop sends
    }
  }

  return {
    ...initialState(),
    pairing: null, voiceOut: false, frame: null, uploading: false,

    async restore() {
      if (get().link !== 'restoring') return;
      const raw = await SecureStore.getItemAsync(PAIR_KEY, SECURE).catch(() => null);
      const p = raw ? (JSON.parse(raw) as Pairing) : null;
      if (p?.token) connect(p); else dispatch({ type: 'local/link', link: 'unpaired' });
    },

    async pair(input) {
      const p = parsePairing(input);
      if (!p) return 'That isn’t a pairing code. Scan the QR code on the laptop (Orbi → Phone).';
      await SecureStore.setItemAsync(PAIR_KEY, JSON.stringify(p), SECURE);
      connect(p);
      return null;
    },

    async forget() {
      relay?.stop();
      relay = null;
      stopScreenLoops();
      hush();
      await SecureStore.deleteItemAsync(PAIR_KEY, SECURE);
      set({ pairing: null });
      dispatch({ type: 'local/reset', link: 'unpaired' });
    },

    send(text) {
      const t = text.trim().slice(0, 2000);
      if (!t || !relay) return;
      const id = newId('y');
      hush(); // a new command interrupts whatever Orbi was saying, as on the PWA
      dispatch({ type: 'local/you', id, text: t });
      relay.post('/command', { text: t }).catch((e: Error) => { dispatch({ type: 'local/failed', id }); note(`✕ ${e.message}`); });
    },

    async answer(askId, approve) {
      const ask: Ask | undefined = get().asks.find((a) => a.id === askId);
      if (!ask || ask.closed || ask.mine || !relay) return;
      dispatch({ type: 'local/answered', id: askId, mine: approve ? 'yes' : 'no' });
      try {
        const sig = signAnswer(await deviceKey(), askId, approve, ask.nonce);
        await relay.post('/confirm-reply', { id: askId, approve, sig });
      } catch (e) {
        dispatch({ type: 'local/answered', id: askId, mine: undefined }); // still open: answer again or on the laptop
        note(`Couldn’t reach the laptop: ${(e as Error).message}`);
      }
    },

    markPrompted(askId) {
      dispatch({ type: 'local/prompted', id: askId });
    },

    stop() {
      hush();
      relay?.post('/stop', {}).catch(() => {});
    },

    hush,

    setVoiceOut(on) {
      if (!on) hush();
      set({ voiceOut: on });
    },

    screenStart() {
      const r = relay;
      if (!r || get().link !== 'online' || get().screen === 'asking' || get().screen === 'live') return;
      stopScreenLoops();
      const gen = screenGen;
      dispatch({ type: 'local/screen', screen: 'asking' });
      r.post('/screen', { op: 'start' }).catch((e: Error) => { if (gen === screenGen) { dispatch({ type: 'local/screen', screen: 'ended' }); note(`✕ ${e.message}`); } });
      beat = setInterval(() => r.post('/screen', { op: 'beat' }).catch(() => {}), 3000); // the laptop ends the view after 10 s of silence
      void pollFrames(gen);
    },

    screenStop() {
      const s = get().screen;
      if (s !== 'asking' && s !== 'live') return;
      dispatch({ type: 'local/screen', screen: 'ended' });
      relay?.post('/screen', { op: 'stop' }).catch(() => {});
    },

    screenInput(op) {
      if (get().screen !== 'live') return;
      relay?.post('/screen', op).catch((e: Error) => note(`✕ ${e.message}`));
    },

    async sendFile() {
      if (!relay || get().uploading) return;
      const pick = await DocumentPicker.getDocumentAsync({ copyToCacheDirectory: true, multiple: false });
      if (pick.canceled || !pick.assets?.[0]) return;
      const a = pick.assets[0];
      if ((a.size ?? 0) > MAX_UPLOAD) return note(`✕ ${a.name} is over 25 MB`);
      set({ uploading: true });
      note(`⬆ sending ${a.name}${a.size ? ` (${fmtSize(a.size)})` : ''} to the laptop…`);
      try {
        await relay.upload(a.name, await new File(a.uri).bytes()); // the laptop confirms with its own "saved …" note
      } catch (e) {
        note(`✕ couldn’t send ${a.name}: ${(e as Error).message}`);
      } finally {
        set({ uploading: false });
      }
    },

    fetchFile(file) {
      const f = new File(Paths.cache, cacheName(file));
      if (f.exists && f.size > 0) return Promise.resolve(f.uri); // already here (same relay id): no second download
      const pending = downloads.get(f.uri);
      if (pending) return pending; // an inline image and the viewer asked at once: one download
      if (!relay) return Promise.reject(new Error('Not connected to the laptop.'));
      const r = relay;
      const job = (async () => {
        const bytes = await r.download(file.url);
        if (f.exists) f.delete();
        f.create();
        f.write(bytes);
        return f.uri;
      })().finally(() => downloads.delete(f.uri));
      downloads.set(f.uri, job);
      return job;
    },

    async shareFile(file) {
      try {
        const uri = await get().fetchFile(file);
        const pdf = fileKind(file.name) === 'pdf';
        await Sharing.shareAsync(uri, pdf ? { mimeType: 'application/pdf', UTI: 'com.adobe.pdf', dialogTitle: file.name } : { dialogTitle: file.name });
      } catch (e) {
        note(`✕ ${(e as Error).message}`);
      }
    },
  };
});

// Foreground: reconnect now (iOS drops the stream in the background). Background: stop the screen view,
// like the PWA does when it's hidden, so the laptop isn't left streaming to nobody.
AppState.addEventListener('change', (s) => {
  if (s === 'active') relay?.kick();
  if (s === 'background') useDw.getState().screenStop();
});

export const AGENT_LABEL = {
  idle: 'Ready', listening: 'Listening…', thinking: 'Thinking…', speaking: 'Speaking…', acting: 'Working on it…',
} as const;
