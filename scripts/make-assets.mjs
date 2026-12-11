// Generates every Kaizen app asset from vector art: 改 on a theme-tinted black, one icon per colour theme.
// Default icon = Kin (gold); the others are alternate icons the app can switch to (expo-alternate-app-icons).
// Run: node scripts/make-assets.mjs [preview.png]   (needs Yu Gothic Bold from Windows, C:/Windows/Fonts/YuGothB.ttc)
import { Resvg } from '@resvg/resvg-js';
import { mkdirSync, writeFileSync } from 'node:fs';

const font = { fontFiles: ['C:/Windows/Fonts/YuGothB.ttc'], loadSystemFonts: false, defaultFontFamily: 'Yu Gothic' };

// keep in sync with ACCENTS in src/components/theme.ts
export const THEMES = {
  kin: { a: '#E9C46A', a2: '#B8892B', top: '#F8E3A0', bottom: '#B8892B', bg: '#0B0A09' },
  shu: { a: '#E8452C', a2: '#FF9A7A', top: '#FF8466', bg: '#0E0D0C' },
  ruri: { a: '#4C7DFF', a2: '#9DB8FF', top: '#8FB0FF', bg: '#090B12' },
  fuji: { a: '#9B7BFF', a2: '#CDBDFF', top: '#C4B0FF', bg: '#0C0A12' },
  sakura: { a: '#FF8FB1', a2: '#FFC7D7', top: '#FFC2D5', bg: '#0F0B0D' },
  asagi: { a: '#22C3C9', a2: '#8EE7EA', top: '#7DE6EA', bg: '#070C0D' },
  mikan: { a: '#FF8A3D', a2: '#FFC291', top: '#FFB27A', bg: '#0E0B08' },
  wakatake: { a: '#4FD18B', a2: '#A3EBC4', top: '#93E9BB', bg: '#080D0A' },
  neon: { a: '#FF2D78', a2: '#00E5FF', top: '#FF6FA3', bg: '#07070A', glitch: true },
  lime: { a: '#C6F432', a2: '#E4FF8A', top: '#E6FF8F', bg: '#0A0A0B' },
};
export const DEFAULT_THEME = 'kin';

const glyph = (fill, size, y, extra = '') =>
  `<text x="512" y="${y}" font-family="Yu Gothic" font-weight="700" font-size="${size}" text-anchor="middle" fill="${fill}" ${extra}>改</text>`;

/** The 改 mark for a theme at a scale (1 = full icon). Gradient fill + soft glow; neon gets the glitch offset. */
function mark(t, scale = 1, id = 'm') {
  const size = 560 * scale, y = 512 + 188 * scale, off = 16 * scale;
  const defs = `<defs>
    <linearGradient id="${id}g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${t.top}"/><stop offset="1" stop-color="${t.bottom ?? t.a}"/></linearGradient>
    <filter id="${id}b" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="${18 * scale}"/></filter></defs>`;
  if (t.glitch) {
    return `${defs}<g filter="url(#${id}b)" opacity="0.9">${glyph(t.a, size, y)}</g>
      <g transform="translate(${-off},0)">${glyph(t.a2, size, y, 'opacity="0.9"')}</g>
      <g transform="translate(${off * 0.9},0)">${glyph(t.a, size, y)}</g>`;
  }
  return `${defs}<g filter="url(#${id}b)" opacity="0.55">${glyph(t.a, size, y)}</g>${glyph(`url(#${id}g)`, size, y)}`;
}

const background = (t, id = 'h') => `<rect width="1024" height="1024" fill="${t.bg}"/>
  <defs><radialGradient id="${id}" cx="0.5" cy="0.42" r="0.62"><stop offset="0" stop-color="${t.a}" stop-opacity="0.14"/><stop offset="1" stop-color="${t.a}" stop-opacity="0"/></radialGradient></defs>
  <rect width="1024" height="1024" fill="url(#${id})"/>
  ${t.glitch ? Array.from({ length: 26 }, (_, i) => `<rect x="0" y="${i * 40 + 18}" width="1024" height="2" fill="#FFFFFF" opacity="0.025"/>`).join('') : ''}`;

const svg = (inner) => `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">${inner}</svg>`;
const out = (file, inner, px = 1024) => {
  writeFileSync(file, new Resvg(svg(inner), { font, fitTo: { mode: 'width', value: px } }).render().asPng());
  console.log(file, px);
};

mkdirSync('assets/icons', { recursive: true });
const d = THEMES[DEFAULT_THEME];
out('assets/icon.png', background(d) + mark(d));                         // iOS light + default (opaque)
out('assets/icon-ios-dark.png', mark(d));                                // iOS dark: transparent
out('assets/icon-ios-tinted.png', glyph('#FFFFFF', 560, 700));           // iOS tinted: grayscale, system tints it
out('assets/android-icon-foreground.png', mark(d, 0.62));                // inside the 66% adaptive safe zone
out('assets/android-icon-background.png', background(d));
out('assets/android-icon-monochrome.png', glyph('#FFFFFF', 560 * 0.62, 512 + 188 * 0.62));
out('assets/splash-icon.png', mark(d, 0.9));
out('assets/notification-icon.png', glyph('#FFFFFF', 760, 790), 96);
out('assets/favicon.png', background(d) + mark(d), 48);

for (const [k, t] of Object.entries(THEMES)) {
  if (k === DEFAULT_THEME) continue;
  out(`assets/icons/${k}.png`, background(t) + mark(t));                 // iOS alternate icon
  out(`assets/icons/${k}-dark.png`, mark(t));                            // iOS dark variant
  out(`assets/icons/${k}-fg.png`, mark(t, 0.62));                        // Android adaptive foreground
}

// preview sheet of every theme icon
const cell = 220, gap = 24, keys = Object.keys(THEMES), cols = 5;
const W = gap + cols * (cell + gap), H = gap + Math.ceil(keys.length / cols) * (cell + gap + 30);
const tiles = keys.map((k, i) => {
  const x = gap + (i % cols) * (cell + gap), y = gap + Math.floor(i / cols) * (cell + gap + 30);
  return `<g transform="translate(${x},${y})"><clipPath id="c${i}"><rect width="${cell}" height="${cell}" rx="50"/></clipPath>
    <g clip-path="url(#c${i})"><svg width="${cell}" height="${cell}" viewBox="0 0 1024 1024">${background(THEMES[k], `h${i}`) + mark(THEMES[k], 1, `p${i}`)}</svg></g>
    <text x="${cell / 2}" y="${cell + 24}" font-family="Yu Gothic" font-weight="700" font-size="20" text-anchor="middle" fill="#EDEDED">${k}</text></g>`;
}).join('');
writeFileSync(process.argv[2] ?? 'assets/icons/_preview.png',
  new Resvg(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><rect width="${W}" height="${H}" fill="#161618"/>${tiles}</svg>`, { font }).render().asPng());
console.log('preview written');
