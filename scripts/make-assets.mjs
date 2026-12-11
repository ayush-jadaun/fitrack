// Generates every Kaizen app asset (Neon Tokyo: 改 in magenta/cyan glitch glow on black) from vector art.
// Run: node scripts/make-assets.mjs   (needs Yu Gothic Bold from Windows, C:/Windows/Fonts/YuGothB.ttc)
import { Resvg } from '@resvg/resvg-js';
import { writeFileSync } from 'node:fs';

const font = { fontFiles: ['C:/Windows/Fonts/YuGothB.ttc'], loadSystemFonts: false, defaultFontFamily: 'Yu Gothic' };
export const BG = '#07070A', MAGENTA = '#FF2D78', CYAN = '#00E5FF';

const glyph = (fill, size, y, extra = '') =>
  `<text x="512" y="${y}" font-family="Yu Gothic" font-weight="700" font-size="${size}" text-anchor="middle" fill="${fill}" ${extra}>改</text>`;

/** The neon glitch mark at a given scale (1 = full icon size). */
function neon(scale = 1, { glow = true } = {}) {
  const size = 560 * scale, y = 512 + 188 * scale, off = 16 * scale;
  return `
    <defs><filter id="glow" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="${16 * scale}"/></filter></defs>
    ${glow ? `<g filter="url(#glow)" opacity="0.9">${glyph(MAGENTA, size, y)}</g>` : ''}
    <g transform="translate(${-off},0)">${glyph(CYAN, size, y, 'opacity="0.9"')}</g>
    <g transform="translate(${off * 0.9},0)">${glyph(MAGENTA, size, y)}</g>`;
}

const bgFull = `<rect width="1024" height="1024" fill="${BG}"/>
  <defs><radialGradient id="haze" cx="0.5" cy="0.45" r="0.6"><stop offset="0" stop-color="${MAGENTA}" stop-opacity="0.16"/><stop offset="1" stop-color="${MAGENTA}" stop-opacity="0"/></radialGradient></defs>
  <rect width="1024" height="1024" fill="url(#haze)"/>
  ${Array.from({ length: 26 }, (_, i) => `<rect x="0" y="${i * 40 + 18}" width="1024" height="2" fill="#FFFFFF" opacity="0.025"/>`).join('')}`;

const svg = (inner, size = 1024) => `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 1024 1024">${inner}</svg>`;
const out = (file, inner, px = 1024) => {
  writeFileSync(`assets/${file}`, new Resvg(svg(inner, px), { font, fitTo: { mode: 'width', value: px } }).render().asPng());
  console.log('assets/' + file, px);
};

out('icon.png', bgFull + neon(1));                                   // iOS light + default (no transparency)
out('icon-ios-dark.png', neon(1));                                    // iOS dark: transparent, system draws the dark backdrop
out('icon-ios-tinted.png', glyph('#FFFFFF', 560, 700));               // iOS tinted: grayscale on transparent, system tints it
out('android-icon-foreground.png', neon(0.62));                       // inside the 66% adaptive safe zone
out('android-icon-background.png', bgFull);
out('android-icon-monochrome.png', glyph('#FFFFFF', 560 * 0.62, 512 + 188 * 0.62)); // Android 13+ themed icons
out('splash-icon.png', neon(0.9));                                    // centred on the BG colour by the splash plugin
out('notification-icon.png', glyph('#FFFFFF', 760, 790), 96);        // Android status bar: white silhouette
out('favicon.png', bgFull + neon(1), 48);
