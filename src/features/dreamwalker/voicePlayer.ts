// Orbi's own voice on the phone: 24 kHz Int16 PCM chunks from the laptop, scheduled back to back on the audio
// clock (a port of the PWA's playChunk / renderer/audio/mouth.ts). Returns false when this build can't play PCM,
// so the caller falls back to reading the finished reply with the system voice.
import { audioApi } from './native';
import { PCM_RATE, fromBase64, pcm16ToFloat32 } from './protocol';

type Ctx = InstanceType<NonNullable<ReturnType<typeof audioApi>>['AudioContext']>;
type Src = ReturnType<Ctx['createBufferSource']>;

let ctx: Ctx | null = null;
let head = 0; // when the next chunk starts, on ctx.currentTime
const live = new Set<Src>();

export const canPlayPcm = () => audioApi() !== null;

export function playChunk(b64: string): boolean {
  const lib = audioApi();
  if (!lib) return false;
  try {
    ctx ??= new lib.AudioContext({ sampleRate: PCM_RATE });
    if (ctx.state === 'suspended') void ctx.resume();
    const samples = pcm16ToFloat32(fromBase64(b64));
    if (!samples.length) return true;
    const buf = ctx.createBuffer(1, samples.length, PCM_RATE);
    buf.copyToChannel(samples, 0);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.connect(ctx.destination);
    const now = ctx.currentTime;
    if (head < now) head = now + 0.08; // small lead so the first chunk doesn't start late and click
    src.start(head);
    head += buf.duration;
    live.add(src);
    src.onended = () => { live.delete(src); };
    return true;
  } catch {
    return false;
  }
}

/** Interrupted (Stop, a new command, hold-to-talk, or the laptop's audio-stop): drop everything queued. */
export function stopVoice(): void {
  for (const s of live) {
    try { s.onended = null; s.stop(); } catch { /* already ended */ }
  }
  live.clear();
  head = 0;
}
