// Palette preview sheet: app icon + a mini Today screen per colour (traditional Japanese colour names).
import { Resvg } from '@resvg/resvg-js';
import { writeFileSync } from 'node:fs';
const font = { fontFiles: ['C:/Windows/Fonts/YuGothB.ttc', 'C:/Windows/Fonts/YuGothM.ttc'], loadSystemFonts: false, defaultFontFamily: 'Yu Gothic' };
const P = [
  ['1 · Shu 朱 vermilion', '#E8452C', '#0E0D0C'],
  ['2 · Ruri 瑠璃 lapis blue', '#4C7DFF', '#090B12'],
  ['3 · Fuji 藤 wisteria', '#9B7BFF', '#0C0A12'],
  ['4 · Kin 金 gold', '#E9C46A', '#0B0A09'],
  ['5 · Sakura 桜 pink', '#FF8FB1', '#0F0B0D'],
  ['6 · Asagi 浅葱 teal', '#22C3C9', '#070C0D'],
  ['7 · Mikan 蜜柑 orange', '#FF8A3D', '#0E0B08'],
  ['8 · Wakatake 若竹 jade', '#4FD18B', '#080D0A'],
];
const W = 330, H = 600, G = 30, COLS = 4;
const card = ([name, a, bg], i) => {
  const x = G + (i % COLS) * (W + G), y = G + Math.floor(i / COLS) * (H + G);
  const r = 64, c = 2 * Math.PI * r;
  return `<g transform="translate(${x},${y})">
    <rect width="${W}" height="${H}" rx="36" fill="${bg}" stroke="#2A2A2E"/>
    <rect x="24" y="24" width="72" height="72" rx="17" fill="${bg}" stroke="#2A2A2E"/>
    <text x="60" y="80" font-family="Yu Gothic" font-weight="700" font-size="48" text-anchor="middle" fill="${a}">改</text>
    <text x="112" y="56" font-family="Yu Gothic" font-weight="700" font-size="22" fill="#F2F2F2">Good evening</text>
    <text x="112" y="84" font-family="Yu Gothic" font-size="15" fill="#8E8E94">Friday, 11 December</text>
    <rect x="24" y="118" width="${W - 48}" height="230" rx="22" fill="#FFFFFF" fill-opacity="0.045" stroke="#FFFFFF" stroke-opacity="0.07"/>
    <circle cx="${W / 2}" cy="225" r="${r}" fill="none" stroke="#FFFFFF" stroke-opacity="0.08" stroke-width="12"/>
    <circle cx="${W / 2}" cy="225" r="${r}" fill="none" stroke="${a}" stroke-width="12" stroke-linecap="round"
      stroke-dasharray="${c * 0.68} ${c}" transform="rotate(-90 ${W / 2} 225)"/>
    <text x="${W / 2}" y="232" font-family="Yu Gothic" font-weight="700" font-size="30" text-anchor="middle" fill="#F2F2F2">1,289</text>
    <text x="${W / 2}" y="256" font-family="Yu Gothic" font-size="13" text-anchor="middle" fill="#8E8E94">kcal left</text>
    <text x="44" y="322" font-family="Yu Gothic" font-size="14" fill="#8E8E94">Protein 98 / 145 g</text>
    <rect x="44" y="330" width="${W - 88}" height="8" rx="4" fill="#FFFFFF" fill-opacity="0.08"/>
    <rect x="44" y="330" width="${(W - 88) * 0.68}" height="8" rx="4" fill="${a}"/>
    <rect x="24" y="364" width="${W - 48}" height="92" rx="22" fill="#FFFFFF" fill-opacity="0.045" stroke="#FFFFFF" stroke-opacity="0.07"/>
    <rect x="44" y="388" width="22" height="22" rx="6" fill="${a}"/>
    <path d="M49 399 l4 4 l8 -9" stroke="${bg}" stroke-width="3" fill="none" stroke-linecap="round"/>
    <text x="78" y="405" font-family="Yu Gothic" font-weight="700" font-size="16" fill="#F2F2F2">Pay rent</text>
    <text x="78" y="430" font-family="Yu Gothic" font-size="13" fill="${a}">P1 · Today 9:00</text>
    <rect x="24" y="474" width="${W - 48}" height="54" rx="27" fill="${a}"/>
    <text x="${W / 2}" y="508" font-family="Yu Gothic" font-weight="700" font-size="17" text-anchor="middle" fill="${bg}">Start Push day</text>
    <text x="${W / 2}" y="${H - 28}" font-family="Yu Gothic" font-weight="700" font-size="17" text-anchor="middle" fill="${a}">${name}</text>
  </g>`;
};
const rows = Math.ceil(P.length / COLS), SW = G + COLS * (W + G), SH = G + rows * (H + G);
const sheet = `<svg xmlns="http://www.w3.org/2000/svg" width="${SW}" height="${SH}"><rect width="${SW}" height="${SH}" fill="#161618"/>${P.map(card).join('')}</svg>`;
writeFileSync(process.argv[2], new Resvg(sheet, { font }).render().asPng());
console.log('wrote', process.argv[2]);
