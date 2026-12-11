import { useColorScheme } from 'react-native';
import { useSettings } from '@/hooks/useSettings';

/** Colour themes, named after traditional Japanese colours. `a` = accent on dark, `a2` = secondary accent,
 *  `light` = accent darkened for white backgrounds, `bg` = the theme's tinted near-black. */
export const ACCENTS = {
  kin: { name: 'Kin', kanji: '金', label: 'Gold', a: '#E9C46A', a2: '#B8892B', light: '#8A6200', bg: '#0B0A09' },
  shu: { name: 'Shu', kanji: '朱', label: 'Vermilion', a: '#E8452C', a2: '#FF9A7A', light: '#C2361E', bg: '#0E0D0C' },
  ruri: { name: 'Ruri', kanji: '瑠璃', label: 'Lapis blue', a: '#4C7DFF', a2: '#9DB8FF', light: '#2F5BD8', bg: '#090B12' },
  fuji: { name: 'Fuji', kanji: '藤', label: 'Wisteria', a: '#9B7BFF', a2: '#CDBDFF', light: '#6A45E8', bg: '#0C0A12' },
  sakura: { name: 'Sakura', kanji: '桜', label: 'Cherry blossom', a: '#FF8FB1', a2: '#FFC7D7', light: '#C92D62', bg: '#0F0B0D' },
  asagi: { name: 'Asagi', kanji: '浅葱', label: 'Teal', a: '#22C3C9', a2: '#8EE7EA', light: '#0B8287', bg: '#070C0D' },
  mikan: { name: 'Mikan', kanji: '蜜柑', label: 'Mandarin', a: '#FF8A3D', a2: '#FFC291', light: '#C2540A', bg: '#0E0B08' },
  wakatake: { name: 'Wakatake', kanji: '若竹', label: 'Young bamboo', a: '#4FD18B', a2: '#A3EBC4', light: '#16884A', bg: '#080D0A' },
  neon: { name: 'Neon', kanji: '電', label: 'Tokyo neon', a: '#FF2D78', a2: '#00E5FF', light: '#D1125A', bg: '#07070A' },
  lime: { name: 'Lime', kanji: '黄緑', label: 'Original lime', a: '#C6F432', a2: '#E4FF8A', light: '#5B8C00', bg: '#0A0A0B' },
} as const;
export type AccentKey = keyof typeof ACCENTS;

const hex = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const toHex = (rgb: number[]) => '#' + rgb.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('').toUpperCase();
/** Mix colour `a` toward `b` by t (0..1). */
export const mix = (a: string, b: string, t: number) => { const x = hex(a), y = hex(b); return toHex(x.map((v, i) => v + (y[i] - v) * t)); };
const lum = (h: string) => {
  const [r, g, b] = hex(h).map((v) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
/** Black or white text, whichever reads better on `bg` (WCAG contrast). */
export const onColor = (bg: string) => ((lum(bg) + 0.05) / 0.05 > 1.05 / (lum(bg) + 0.05) ? '#0B0A09' : '#FFFFFF');

const dark = {
  bg: '#0A0A0B',
  surface: '#141416',
  surface2: '#1E1E21',
  border: '#3A3A42',
  line: '#26262B', // quiet card edge: visible, not loud
  text: '#F4F4F5',
  muted: '#9A9AA2',
  accent: '#C6F432' as string,
  accent2: '#E4FF8A' as string,
  accentText: '#0A0A0B',
  protein: '#4FC3F7',
  carbs: '#FFB74D',
  fat: '#F06292',
  danger: '#FF5A5F',
  good: '#4ADE80',
  warn: '#FACC15',
};

const light: typeof dark = {
  bg: '#FFFFFF',
  surface: '#F4F4F5',
  surface2: '#E8E8EB',
  border: '#D9D9DE',
  line: '#E4E4E8',
  text: '#0A0A0B',
  muted: '#5F5F68',
  accent: '#5B8C00',
  accent2: '#8DBF2A',
  accentText: '#FFFFFF',
  protein: '#0277BD',
  carbs: '#E65100',
  fat: '#C2185B',
  danger: '#D32F2F',
  good: '#15803D',
  warn: '#A16207',
};

/** Build the full palette for a theme: tinted dark surfaces from the theme's near-black, accent on top. */
export function paletteFor(key: AccentKey, mode: 'dark' | 'light') {
  const t = ACCENTS[key] ?? ACCENTS.kin;
  if (mode === 'light') return { ...light, accent: t.light, accent2: mix(t.light, '#FFFFFF', 0.35), accentText: onColor(t.light) };
  return {
    ...dark,
    bg: t.bg, surface: mix(t.bg, '#FFFFFF', 0.055), surface2: mix(t.bg, '#FFFFFF', 0.1),
    line: mix(t.bg, '#FFFFFF', 0.12), border: mix(t.bg, '#FFFFFF', 0.22),
    accent: t.a, accent2: t.a2, accentText: onColor(t.a),
  };
}

export type Colors = typeof dark;

const cache = new Map<string, Colors>();
export function useColors(): Colors {
  const pref = useSettings((s) => s.theme);
  const accent = useSettings((s) => s.accent);
  const system = useColorScheme();
  const mode = pref === 'system' ? (system ?? 'dark') : pref;
  const k = `${accent}:${mode}`;
  if (!cache.has(k)) cache.set(k, paletteFor(accent, mode));
  return cache.get(k)!;
}

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24 };
