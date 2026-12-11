// Renders every ModuleIcon (inactive + active) and Illustration into one preview sheet, once per sample theme.
// Run: node scripts/art-preview.mjs [out.png]
import { Resvg } from '@resvg/resvg-js';
import { writeFileSync } from 'node:fs';
import { ICONS, ILLUSTRATIONS, iconSvg, illustrationSvg, secondary } from '../src/components/art/data.ts';

const font = { fontFiles: ['C:/Windows/Fonts/YuGothB.ttc'], loadSystemFonts: false, defaultFontFamily: 'Yu Gothic' };
const inner = (svg) => svg.replace(/^<svg[^>]*>/, '').replace(/<\/svg>$/, '');
const label = (x, y, t) => `<text x="${x}" y="${y}" font-family="Yu Gothic" font-size="14" text-anchor="middle" fill="#B8B8C0">${t}</text>`;
const THEMES = [
  { name: 'Kin (gold)', bg: '#0B0A09', card: '#15130F', accent: '#E9C46A', muted: '#8F8A80' },
  { name: 'Shu (vermilion)', bg: '#0E0D0C', card: '#171514', accent: '#E8452C', muted: '#8F8A86' },
];

const icons = Object.keys(ICONS), ills = Object.keys(ILLUSTRATIONS);
const W = 1480, cellI = 120, cellL = 200, block = 440;
const parts = [];
THEMES.forEach((t, ti) => {
  const a = t.accent, a2 = secondary(t.accent, t.accent2);
  const top = ti * block;
  parts.push(`<rect y="${top}" width="${W}" height="${block}" fill="${t.bg}"/>`);
  let y = top + 40;
  parts.push(`<text x="40" y="${y}" font-family="Yu Gothic" font-weight="700" font-size="22" fill="#FFF">${t.name}: module icons (inactive · active)</text>`);
  y += 30;
  icons.forEach((n, i) => {
    const x = 40 + i * cellI;
    parts.push(`<svg x="${x + 10}" y="${y}" width="40" height="40" viewBox="0 0 24 24">${inner(iconSvg(n, t.muted))}</svg>`);
    parts.push(`<svg x="${x + 56}" y="${y}" width="40" height="40" viewBox="0 0 24 24">${inner(iconSvg(n, a, true, a2))}</svg>`);
    parts.push(label(x + 52, y + 64, n));
  });
  y += 110;
  parts.push(`<text x="40" y="${y}" font-family="Yu Gothic" font-weight="700" font-size="22" fill="#FFF">Illustrations</text>`);
  y += 20;
  ills.forEach((n, i) => {
    const x = 40 + i * cellL;
    parts.push(`<rect x="${x}" y="${y}" width="180" height="180" rx="22" fill="${t.card}"/>`);
    parts.push(`<svg x="${x}" y="${y}" width="180" height="180" viewBox="0 0 200 200">${inner(illustrationSvg(n, { a, a2 }))}</svg>`);
    parts.push(label(x + 90, y + 204, n));
  });
});
const H = THEMES.length * block;
const sheet = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">${parts.join('')}</svg>`;
const out = process.argv[2] ?? 'C:/Users/Ayush/AppData/Local/Temp/kaizen-art.png';
writeFileSync(out, new Resvg(sheet, { font }).render().asPng());
console.log('wrote', out);
