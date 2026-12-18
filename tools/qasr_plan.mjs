// Qasr layout plan: builds the map in Node and writes a top-down SVG of every walkable region
// (shaded by floor height, roofed regions hatched), callout names, objectives, spawns and the
// tested routes. Optional PNG via ImageMagick when available.
//
//   node --import ./tools/three-resolve.mjs tools/qasr_plan.mjs [--out /path/plan.svg] [--png]
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { buildMap } from '../src/map/qasr.js';
import { CALLOUTS } from '../src/map/qasr/layout.js';

const args = process.argv.slice(2);
const out = args.includes('--out') ? args[args.indexOf('--out') + 1] : '/tmp/qasr_plan.svg';
let props = null;
try { props = await import('../src/map/props.js'); } catch { props = null; }
const map = await buildMap({ textures: null, props, decor: false });

const X0 = -2000, X1 = 2050, Y0 = -2650, Y1 = 1750, PAD = 40, SC = 0.25;
const W = (X1 - X0) * SC + PAD * 2, H = (Y1 - Y0) * SC + PAD * 2;
const px = (x) => (PAD + (x - X0) * SC).toFixed(1), py = (y) => (PAD + (Y1 - y) * SC).toFixed(1);
const zc = (z) => {
  const t = Math.max(0, Math.min(1, (z + 40) / 300));
  const a = [196, 170, 128], b = [246, 236, 214];
  return `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * t)).join(',')})`;
};
const svg = [];
svg.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="DejaVu Sans, sans-serif">`);
svg.push(`<defs><pattern id="hatch" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="8" stroke="rgba(60,40,20,0.35)" stroke-width="2"/></pattern></defs>`);
svg.push(`<rect width="${W}" height="${H}" fill="#7a6f62"/>`);
for (const R of map.regions) {
  if (/far/.test(R.id)) continue;
  const z = R.poly.reduce((s, p) => s + p[2], 0) / R.poly.length;
  const pts = R.poly.map((p) => `${px(p[0])},${py(p[1])}`).join(' ');
  svg.push(`<polygon points="${pts}" fill="${zc(z)}" stroke="rgba(70,50,30,0.35)" stroke-width="0.6"/>`);
  if (R.ceil != null) svg.push(`<polygon points="${pts}" fill="url(#hatch)"/>`);
}
const box = (z, col, dash = '') => {
  const x0 = z.min.x, x1 = z.max.x, y0 = -z.max.z, y1 = -z.min.z;
  svg.push(`<rect x="${px(x0)}" y="${py(y1)}" width="${((x1 - x0) * SC).toFixed(1)}" height="${((y1 - y0) * SC).toFixed(1)}" fill="none" stroke="${col}" stroke-width="2.5" ${dash}/>`);
};
box(map.bombsites.A, '#e2581c'); box(map.bombsites.B, '#e2581c');
box(map.buyzones.T, '#b8322a', 'stroke-dasharray="6 4"'); box(map.buyzones.CT, '#2f5fa8', 'stroke-dasharray="6 4"');
// routes (from tools/qasr_routes.mjs)
const R = (await import('./qasr_routes_data.mjs')).ROUTES;
const colOf = (n) => (n.startsWith('r_') ? '#b8322a' : n.startsWith('w_') ? '#2f5fa8' : '#5a5a5a');
for (const [name, pts] of Object.entries(R)) {
  if (!/^[rw]_/.test(name)) continue;
  svg.push(`<polyline points="${pts.map((p) => `${px(p[0])},${py(p[1])}`).join(' ')}" fill="none" stroke="${colOf(name)}" stroke-width="2" stroke-opacity="0.75" stroke-dasharray="${name.includes('roof') || name.includes('dyers') ? '3 3' : ''}"/>`);
}
for (const sp of map.spawns.T) svg.push(`<circle cx="${px(sp.pos.x)}" cy="${py(-sp.pos.z)}" r="3" fill="#b8322a"/>`);
for (const sp of map.spawns.CT) svg.push(`<circle cx="${px(sp.pos.x)}" cy="${py(-sp.pos.z)}" r="3" fill="#2f5fa8"/>`);
for (const [, x0, y0, , x1, y1, , label] of CALLOUTS) {
  svg.push(`<text x="${px((x0 + x1) / 2)}" y="${py((y0 + y1) / 2)}" font-size="11" text-anchor="middle" fill="#2a2118" stroke="rgba(255,250,240,0.8)" stroke-width="3" paint-order="stroke">${label.replace("'", '&#39;')}</text>`);
}
svg.push(`<text x="${px((map.bombsites.A.min.x + map.bombsites.A.max.x) / 2)}" y="${py(-map.bombsites.A.max.z) - 6}" font-size="22" font-weight="bold" text-anchor="middle" fill="#e2581c">A</text>`);
svg.push(`<text x="${px((map.bombsites.B.min.x + map.bombsites.B.max.x) / 2)}" y="${py(-map.bombsites.B.max.z) - 6}" font-size="22" font-weight="bold" text-anchor="middle" fill="#e2581c">B</text>`);
svg.push(`<text x="${PAD}" y="${H - 12}" font-size="12" fill="#f4ead8">Qasr plan: floor height light = high; hatched = roofed; red = Raider routes/spawns, blue = Warden; dashed = Rooftops / Dyers' Lane; 1 grid = Source units x0.25</text>`);
svg.push('</svg>');
fs.writeFileSync(out, svg.join('\n'));
console.log('wrote', out);
if (args.includes('--png')) {
  try { execFileSync('convert', [out, out.replace(/\.svg$/, '.png')]); console.log('wrote', out.replace(/\.svg$/, '.png')); } catch (e) { console.log('png failed:', e.message); }
}
