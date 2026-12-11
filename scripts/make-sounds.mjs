// Synthesises Kaizen's notification sounds (no samples, no licences). 44.1 kHz mono 16-bit WAV, each < 3 s.
// Run: node scripts/make-sounds.mjs
import { writeFileSync } from 'node:fs';
const SR = 44100;

function lowpass(x, cutoff = 2800) {
  const a = Math.exp((-2 * Math.PI * cutoff) / SR);
  let y = 0;
  return x.map((v) => (y = (1 - a) * v + a * y));
}
function wav(samples) {
  samples = lowpass(samples);
  let peak = 1e-9; for (const v of samples) peak = Math.max(peak, Math.abs(v));
  const data = Buffer.alloc(samples.length * 2);
  samples.forEach((s, i) => data.writeInt16LE(Math.round((s / peak) * 0.85 * 32767), i * 2));
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + data.length, 4); h.write('WAVE', 8); h.write('fmt ', 12);
  h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22); h.writeUInt32LE(SR, 24);
  h.writeUInt32LE(SR * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(data.length, 40);
  return Buffer.concat([h, data]);
}
const buf = (sec) => new Float64Array(Math.round(sec * SR));
const add = (out, start, src) => { const o = Math.round(start * SR); for (let i = 0; i < src.length && o + i < out.length; i++) out[o + i] += src[i]; };
const fadeIn = (x, ms = 4) => { const n = Math.round((ms / 1000) * SR); for (let i = 0; i < n && i < x.length; i++) x[i] *= i / n; return x; };

/** Bell/bowl: inharmonic partials with long exponential decays (rin / kane). */
function bell(freq, sec, partials) {
  const x = buf(sec);
  for (let i = 0; i < x.length; i++) {
    const t = i / SR;
    let v = 0;
    for (const [ratio, amp, decay, beat = 0] of partials) {
      v += amp * Math.exp(-t / decay) * Math.sin(2 * Math.PI * freq * ratio * t) * (1 + (beat ? 0.25 * Math.sin(2 * Math.PI * beat * t) : 0));
    }
    x[i] = v;
  }
  return fadeIn(x);
}
/** Karplus-Strong plucked string (koto-like). */
function pluck(freq, sec, damp = 0.996, bright = 0.5) {
  const x = buf(sec), n = Math.round(SR / freq), line = Float64Array.from({ length: n }, () => Math.random() * 2 - 1);
  let idx = 0, prev = 0;
  for (let i = 0; i < x.length; i++) {
    const cur = line[idx];
    const next = damp * (bright * cur + (1 - bright) * prev);
    prev = cur; line[idx] = next; x[i] = cur; idx = (idx + 1) % n;
  }
  return fadeIn(x, 1);
}
/** Taiko: pitch-dropping sine thump + noise skin. */
function taiko(sec = 1.1) {
  const x = buf(sec);
  let phase = 0;
  for (let i = 0; i < x.length; i++) {
    const t = i / SR, f = 55 + 110 * Math.exp(-t * 18);
    phase += (2 * Math.PI * f) / SR;
    x[i] = Math.exp(-t * 4.5) * Math.sin(phase) + 0.35 * Math.exp(-t * 40) * (Math.random() * 2 - 1);
  }
  return fadeIn(x, 1);
}
/** Water drop: fast upward chirp with a tiny ring. */
function drop(sec = 0.5) {
  const x = buf(sec);
  let phase = 0;
  for (let i = 0; i < x.length; i++) {
    const t = i / SR, f = 380 + 1000 * (1 - Math.exp(-t * 30));
    phase += (2 * Math.PI * f) / SR;
    x[i] = Math.exp(-t * 14) * Math.sin(phase);
  }
  return fadeIn(x, 1);
}

const RIN = [[1, 1, 2.6, 2.2], [2.76, 0.32, 1.4, 3.3], [5.4, 0.1, 0.7], [8.93, 0.04, 0.35]];
const sounds = {
  // temple singing bowl: habits, evening check
  rin: () => bell(330, 3.0, RIN),
  // two strikes of a deeper bell: attendance
  kane: () => { const o = buf(2.6); add(o, 0, bell(262, 2.2, RIN)); add(o, 0.45, bell(196, 2.3, RIN)); return o; },
  // pentatonic koto arpeggio (D minor pentatonic-ish, "in" scale feel): meals
  koto: () => { const o = buf(2.4); [146.8, 174.6, 196, 220, 293.7].forEach((f, i) => add(o, i * 0.11, pluck(f, 2.2 - i * 0.1))); return o; },
  // wind-chime pentatonic sparkle: tasks
  chime: () => { const o = buf(2.2); [523.3, 659.3, 784, 1046.5].forEach((f, i) => add(o, i * 0.1, bell(f, 1.8, [[1, 1, 1.0], [2.4, 0.18, 0.4]]))); return o; },
  // taiko hit + small rim: workout time
  taiko: () => { const o = buf(1.4); add(o, 0, taiko()); add(o, 0.18, taiko().map((v) => v * 0.55)); return o; },
  // bright two-coin "ching": bills / money
  coin: () => { const o = buf(1.3); add(o, 0, bell(988, 1.0, [[1, 1, 0.4], [2.7, 0.25, 0.2]])); add(o, 0.08, bell(1319, 1.0, [[1, 1, 0.55], [2.4, 0.2, 0.25]])); return o; },
  // water drop: hydration
  drop: () => { const o = buf(0.9); add(o, 0, drop()); add(o, 0.16, drop().map((v) => v * 0.4)); return o; },
};
for (const [name, make] of Object.entries(sounds)) {
  writeFileSync(`assets/sounds/${name}.wav`, wav(Array.from(make())));
  console.log(`assets/sounds/${name}.wav`);
}
