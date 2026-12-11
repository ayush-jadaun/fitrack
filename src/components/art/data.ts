// Kaizen art as SVG string templates: shared by the RN components (SvgXml) and scripts/art-preview.mjs.
// Colours always come from the active theme (accent + accent2), never hardcoded, so every switchable theme works.
// Pure: no RN imports. Glow = layered wide low-opacity strokes (no <filter>; unreliable in react-native-svg).

export type ArtColors = { a: string; a2: string; muted?: string };
export type IconName = 'today' | 'fitness' | 'attendance' | 'money' | 'tasks' | 'habits' | 'food' | 'gym' | 'run' | 'progress' | 'settings';
export type IllustrationName = 'today' | 'fitness' | 'attendance' | 'money' | 'tasks' | 'habits' | 'empty';

/** Line icons on a 24 grid; stroke comes from the wrapper so any colour works. */
export const ICONS: Record<IconName, string> = {
  today: '<path d="M3 17.5h18M6 21h12"/><path d="M7 17.5a5 5 0 0 1 10 0"/><path d="M12 6.5V9M6 9.5l1.6 1.6M18 9.5l-1.6 1.6"/>',
  fitness: '<path d="M7 6.5v11M17 6.5v11M4 9v6M20 9v6M7 12h10"/>',
  attendance: '<path d="M3 5.5c3.5 1.4 14.5 1.4 18 0"/><path d="M5 9.5h14"/><path d="M7 7v14M17 7v14"/><path d="M12 9.5V7"/>',
  money: '<circle cx="12" cy="12" r="9"/><path d="M8.5 7.8h7M8.5 10.6h7"/><path d="M9.6 7.8c3.6 0 3.6 5.6 0 5.6h-1l5.2 3.4"/>',
  tasks: '<path d="M10 6.5h10M10 12h10M10 17.5h10"/><path d="M3.5 6.5l1.4 1.4L7.6 5.2M3.5 12l1.4 1.4L7.6 10.7M3.5 17.5l1.4 1.4 2.7-2.7"/>',
  habits: '<path d="M12 3c.8 3.4 5.5 5.6 5.5 10.2a5.5 5.5 0 0 1-11 0c0-2.6 1.4-4.2 2.6-5.2.3 2.1 1.3 3.1 2.6 3.6C11.6 9.4 11 6.4 12 3z"/>',
  food: '<path d="M3.5 12.5h17a8.5 8.5 0 0 1-17 0z"/><path d="M12.5 9.5 19 3.5M9.5 9.5 17 2.8"/>',
  gym: '<path d="M8.5 8.5a3.5 3.5 0 0 1 7 0"/><path d="M6.5 13.5a5.5 5.5 0 1 0 11 0c0-1.9-.7-3.3-1.8-4.3H8.3c-1.1 1-1.8 2.4-1.8 4.3z"/>',
  run: '<circle cx="15" cy="4.5" r="1.8"/><path d="M5 10.5l3.5-3 4.5 1 2 3.6 3.5 1.4"/><path d="M13 8.5l-2.6 6 3.6 2.5V21M10.4 14.5 7.5 20.5"/>',
  progress: '<path d="M3 20.5h18"/><path d="M4.5 16l4.5-4.5 3.5 3.5 6.5-7"/><path d="M14.5 8h4.5v4.5"/>',
  settings: '<path d="M4 7h9M17 7h3M4 17h4M12 17h8"/><circle cx="15" cy="7" r="2"/><circle cx="10" cy="17" r="2"/>',
};

/** Full icon SVG in `color`. Focused: a subtle offset copy in accent2 behind the stroke (the app icon's glitch look). */
export function iconSvg(name: IconName, color: string, focused = false, a2?: string) {
  const body = ICONS[name];
  const stroke = (c: string, extra = '') =>
    `<g fill="none" stroke="${c}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" ${extra}>${body}</g>`;
  const ghost = focused ? stroke(a2 ?? color, `transform="translate(-1.1,0.4)" opacity="${a2 ? 0.75 : 0.35}"`) : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">${ghost}${stroke(color)}</svg>`;
}

// --- illustrations (200×200, transparent background so they sit on any card) ---

/** Neon stroke: wide faint halo + crisp line, optional accent2 ghost offset. */
const neon = (body: string, color: string, w: number, ghost?: string) => `
  <g fill="none" stroke="${color}" stroke-linecap="round" stroke-linejoin="round" stroke-width="${w * 3.5}" opacity="0.12">${body}</g>
  ${ghost ? `<g fill="none" stroke="${ghost}" stroke-linecap="round" stroke-linejoin="round" stroke-width="${w}" opacity="0.7" transform="translate(-3.5,1)">${body}</g>` : ''}
  <g fill="none" stroke="${color}" stroke-linecap="round" stroke-linejoin="round" stroke-width="${w}">${body}</g>`;
const kanji = (ch: string, x: number, y: number, size: number, color: string, opacity = 1) =>
  `<text x="${x}" y="${y}" font-family="Yu Gothic, Hiragino Sans, sans-serif" font-weight="700" font-size="${size}" text-anchor="middle" fill="${color}" opacity="${opacity}">${ch}</text>`;
const scan = () => Array.from({ length: 6 }, (_, i) => `<rect x="20" y="${44 + i * 24}" width="160" height="1.5" fill="#FFFFFF" opacity="0.04"/>`).join('');

/** Illustration markup: `a` = theme accent (main lines), `a2` = secondary accent (details, ghost offset). */
export const ILLUSTRATIONS: Record<IllustrationName, (k: ArtColors) => string> = {
  today: ({ a, a2 }) => `${scan()}
    ${neon('<path d="M40 132a60 60 0 0 1 120 0"/>', a, 5, a2)}
    ${kanji('日', 100, 122, 46, a)}
    ${neon('<path d="M100 40v14M50 62l10 9M150 62l-10 9"/>', a, 4)}
    ${neon('<path d="M14 132h172"/><path d="M18 132v-20h14v20M164 132v-28h12v28M178 132v-14h8"/>', a2, 3)}
    ${neon('<path d="M60 152h80"/>', a2, 3)}`,
  fitness: ({ a, a2 }) => `${scan()}
    ${kanji('力', 100, 124, 92, a2, 0.25)}
    ${neon('<path d="M58 66v68M142 66v68M40 80v40M160 80v40M58 100h84"/>', a, 7, a2)}`,
  attendance: ({ a, a2 }) => `${scan()}
    ${neon('<path d="M30 52c25 10 115 10 140 0"/><path d="M42 74h116"/><path d="M58 60v100M142 60v100"/><path d="M100 74V58"/>', a, 6, a2)}
    ${neon('<rect x="78" y="100" width="44" height="44" rx="6"/><path d="M78 115h44M93 100v44M108 100v44"/>', a2, 2.5)}
    ${neon('<path d="M82 133l3 3 5-6M97 133l3 3 5-6"/>', a2, 2.5)}`,
  money: ({ a, a2 }) => `${scan()}
    ${neon('<ellipse cx="62" cy="146" rx="26" ry="8"/><ellipse cx="62" cy="134" rx="26" ry="8"/><ellipse cx="62" cy="122" rx="26" ry="8"/>', a2, 3)}
    ${neon('<circle cx="120" cy="96" r="44"/>', a, 5, a2)}
    ${neon('<path d="M104 76h32M104 88h32M109 76c16 0 16 25 0 25h-5l24 18"/>', a, 4.5)}`,
  tasks: ({ a, a2 }) => `${scan()}
    ${neon('<rect x="56" y="44" width="88" height="116" rx="8"/><path d="M48 44h104M48 160h104"/>', a, 5, a2)}
    ${neon('<path d="M72 74l6 6 11-12M72 102l6 6 11-12M72 130l6 6 11-12"/>', a2, 4)}
    ${neon('<path d="M100 76h28M100 104h28M100 132h20"/>', a, 3.5)}`,
  habits: ({ a, a2 }) => `${scan()}
    ${neon('<path d="M100 36c4 18 30 30 30 56a30 30 0 0 1-60 0c0-14 8-23 14-28 2 11 7 17 14 20-2-14-4-31 2-48z"/>', a, 5, a2)}
    ${[0, 1, 2, 3, 4, 5, 6].map((i) => `<circle cx="${46 + i * 18}" cy="156" r="6" fill="${i < 5 ? a2 : 'none'}" stroke="${a2}" stroke-width="2.5" opacity="${i < 5 ? 0.95 : 0.6}"/>`).join('')}`,
  empty: ({ a, a2 }) => `${scan()}
    ${neon('<path d="M150 70a56 56 0 1 1-30-26"/>', a, 6, a2)}
    ${neon('<path d="M150 46v14M143 53h14"/>', a2, 3)}
    ${kanji('無', 98, 118, 40, a2, 0.4)}`,
};

export const illustrationSvg = (name: IllustrationName, k: ArtColors) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200">${ILLUSTRATIONS[name](k)}</svg>`;

/** Secondary accent: the theme's accent2 when it has one, else the accent at ~45% opacity (#RRGGBBAA). */
export const secondary = (accent: string, accent2?: string) => accent2 ?? (/^#[0-9a-f]{6}$/i.test(accent) ? `${accent}73` : accent);
