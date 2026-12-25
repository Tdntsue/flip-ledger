// 預設封面：原創貓咪插畫，組成一張 SVG 的 data URI（使用者定稿，不要改畫）。
function catHead(x, y, scale, fur, eyes) {
  return `<g transform="translate(${x} ${y}) scale(${scale})"><path d="M-46 30C-58 0-52-30-38-44L-40-80-12-58C-4-60 4-60 12-58L40-80 38-44C52-30 58 0 46 30 30 46-30 46-46 30Z" fill="${fur}"/><circle cx="-16" cy="-6" r="5" fill="${eyes}"/><circle cx="16" cy="-6" r="5" fill="${eyes}"/><path d="M-4 4h8l-4 4z" fill="${eyes}"/></g>`;
}

function glowingStar(x, y, radius) {
  let path = '';
  for (let i = 0; i < 10; i++) {
    const angle = Math.PI / 5 * i - Math.PI / 2;
    const r = i % 2 ? radius * .45 : radius;
    path += `${i ? 'L' : 'M'}${(x + r * Math.cos(angle)).toFixed(1)} ${(y + r * Math.sin(angle)).toFixed(1)}`;
  }
  return `<path d="${path}Z" fill="#fffbe8" stroke="#fffbe8" stroke-width="${radius * .35}" stroke-linejoin="round" filter="url(#gl)"/>`;
}

const BACKGROUND_CATS = [
  [90, 90, 1.6, '#141414', '#555'],
  [330, 60, 1.5, '#6b6b6d', '#2a2a2a'],
  [600, 110, 1.7, '#0e0e0e', '#444'],
  [60, 360, 1.5, '#5d5d5f', '#222'],
  [640, 400, 1.5, '#4a4a4c', '#1a1a1a'],
  [40, 700, 1.8, '#111', '#3a3a3a'],
  [660, 720, 1.6, '#6e6e70', '#2a2a2a'],
  [200, 930, 1.7, '#555557', '#1a1a1a'],
  [520, 960, 1.9, '#0f0f0f', '#444']
];
const STARS = [[90, 520, 30], [610, 600, 26], [560, 250, 22], [140, 860, 28], [600, 880, 20]];

const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 700 990"><defs><radialGradient id="rg" cx=".5" cy=".66" r=".5"><stop offset="0" stop-color="#d9c98f" stop-opacity=".75"/><stop offset="1" stop-color="#d9c98f" stop-opacity="0"/></radialGradient><filter id="gl" x="-1" y="-1" width="3" height="3"><feGaussianBlur stdDeviation="6" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs>
<rect width="700" height="990" fill="#2a2a2c"/>
${BACKGROUND_CATS.map(cat => catHead(...cat)).join('')}
<rect width="700" height="990" fill="url(#rg)"/>
${catHead(350, 700, 2.6, '#fdfcf7', '#111')}
<path d="M248 720l-40 -6M248 736l-38 6M452 720l40 -6M452 736l38 6" stroke="#fdfcf7" stroke-width="7" stroke-linecap="round"/>
${STARS.map(star => glowingStar(...star)).join('')}
<circle cx="250" cy="250" r="9" fill="#fffbe8" filter="url(#gl)"/><circle cx="470" cy="520" r="7" fill="#fffbe8" filter="url(#gl)"/>
<path d="M520 560c-8-12 6-22 14-12 8-10 22 0 14 12l-14 14z" fill="#f2d675"/><path d="M570 520c-5-8 4-14 9-8 5-6 14 0 9 8l-9 9z" fill="#f2d675"/>
</svg>`;

export const DEFAULT_COVER = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
