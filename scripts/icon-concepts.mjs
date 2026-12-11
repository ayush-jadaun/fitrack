// Renders Kaizen icon concepts side by side (preview only).
import { Resvg } from '@resvg/resvg-js';
import { writeFileSync } from 'node:fs';
const font = { fontFiles: ['C:/Windows/Fonts/YuGothB.ttc'], loadSystemFonts: false, defaultFontFamily: 'Yu Gothic' };
const K = (fill, extra = '', size = 560, y = 700) => `<text x="512" y="${y}" font-family="Yu Gothic" font-weight="700" font-size="${size}" text-anchor="middle" fill="${fill}" ${extra}>改</text>`;
const concepts = {
  'Shu vermilion': `<rect width="1024" height="1024" fill="#0E0D0C"/>
    <circle cx="512" cy="512" r="370" fill="none" stroke="#E8452C" stroke-width="10" opacity="0.35"/>${K('#E8452C')}`,
  'Hanko seal': `<rect width="1024" height="1024" fill="#F1E9DA"/>
    <rect x="152" y="152" width="720" height="720" rx="90" fill="#D7322B"/>
    <rect x="196" y="196" width="632" height="632" rx="60" fill="none" stroke="#F1E9DA" stroke-width="14"/>${K('#F1E9DA', '', 470, 680)}`,
  'Neon Tokyo': `<rect width="1024" height="1024" fill="#07070A"/>
    <defs><filter id="g"><feGaussianBlur stdDeviation="14"/></filter></defs>
    <g filter="url(#g)">${K('#FF2D78')}</g>
    <g transform="translate(-16,0)">${K('#00E5FF', 'opacity="0.85"')}</g>
    <g transform="translate(14,0)">${K('#FF2D78')}</g>`,
  'Kin gold': `<rect width="1024" height="1024" fill="#0B0A09"/>
    <defs><linearGradient id="au" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#F6DC8A"/><stop offset="1" stop-color="#B8892B"/></linearGradient></defs>${K('url(#au)')}`,
  'Lime (now)': `<rect width="1024" height="1024" fill="#0B0B0C"/>${K('#C6F432')}`,
};
const names = Object.keys(concepts);
const cell = 300, gap = 40, w = names.length * cell + (names.length + 1) * gap, h = cell + 2 * gap + 50;
const tiles = names.map((n, i) => {
  const x = gap + i * (cell + gap);
  return `<g transform="translate(${x},${gap})">
    <clipPath id="c${i}"><rect width="${cell}" height="${cell}" rx="68"/></clipPath>
    <g clip-path="url(#c${i})"><svg width="${cell}" height="${cell}" viewBox="0 0 1024 1024">${concepts[n]}</svg></g>
    <text x="${cell / 2}" y="${cell + 40}" font-family="Yu Gothic" font-weight="700" font-size="26" text-anchor="middle" fill="#EDEDED">${n}</text></g>`;
}).join('');
const sheet = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="${w}" height="${h}" fill="#1B1B1F"/>${tiles}</svg>`;
writeFileSync(process.argv[2], new Resvg(sheet, { font }).render().asPng());
console.log('wrote', process.argv[2]);
