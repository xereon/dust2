// Route walker for Qasr: drops a player hull and walks every intended route with Quake-style
// slide + 18u step-up movement, proving each route is traversable, that no floor leaks to the
// void, and that every spawn is clear. Also reports lane timings (seconds at 250 u/s and at a
// rifle's 215 u/s) so the Warden/Raider arrival gap can be tuned.
//
//   node --import ./tools/three-resolve.mjs tools/qasr_routes.mjs [--verbose] [--route name]
import * as THREE from 'three';
import { buildMap } from '../src/map/qasr.js';
import { MASK_PLAYER } from '../src/player/collision.js';

const args = process.argv.slice(2);
const VERBOSE = args.includes('--verbose');
const ONLY = args.includes('--route') ? args[args.indexOf('--route') + 1] : null;

const V = (x, y, z) => new THREE.Vector3(x, z, -y);            // Source -> Three
const src = (v) => [Math.round(v.x), Math.round(-v.z), Math.round(v.y)];
const MINS = new THREE.Vector3(-16, 0, -16), MAXS = new THREE.Vector3(16, 72, 16);
const STEP = 18, SPEED = 250, DT = 1 / 64;

let props = null;
try { props = await import('../src/map/props.js'); } catch { props = null; }
const t0 = Date.now();
const map = await buildMap({ textures: null, props });
const buildMs = Date.now() - t0;
const col = map.collision;
const trace = (a, b) => col.hullTrace(MINS, MAXS, a, b, MASK_PLAYER);

function slide(pos, vel, dt) {
  let time = dt;
  const planes = [];
  for (let bump = 0; bump < 4; bump++) {
    const end = pos.clone().addScaledVector(vel, time);
    const tr = trace(pos, end);
    if (tr.allSolid) return { stuck: true };
    if (tr.fraction > 0) pos.copy(tr.endpos);
    if (tr.fraction === 1) break;
    time -= time * tr.fraction;
    planes.push(tr.normal.clone());
    for (const p of planes) { const back = vel.dot(p); if (back < 0) vel.addScaledVector(p, -back * 1.001); }
    if (vel.lengthSq() < 1) break;
  }
  return { stuck: false };
}
function groundTrace(pos, dist) {
  const tr = trace(pos, pos.clone().add(new THREE.Vector3(0, -dist, 0)));
  return { hit: tr.fraction < 1 && !tr.startSolid, end: tr.endpos.clone(), n: tr.normal.clone(), start: tr.startSolid };
}
function move(pos, wish) {
  const p1 = pos.clone(), v1 = wish.clone();
  slide(p1, v1, DT);
  const p2 = pos.clone();
  const up = trace(p2, p2.clone().add(new THREE.Vector3(0, STEP, 0)));
  p2.copy(up.endpos);
  slide(p2, wish.clone(), DT);
  const dn = groundTrace(p2, STEP + 1);
  const stepOk = dn.hit && dn.n.y >= 0.7;
  if (stepOk) p2.copy(dn.end);
  const d1 = Math.hypot(p1.x - pos.x, p1.z - pos.z), d2 = Math.hypot(p2.x - pos.x, p2.z - pos.z);
  pos.copy(stepOk && d2 > d1 + 0.01 ? p2 : p1);
  const g = groundTrace(pos, STEP + 2);
  if (g.hit && g.n.y >= 0.7) { pos.copy(g.end); return { ground: true, n: g.n }; }
  const f = groundTrace(pos, 2000);
  if (!f.hit) return { void: true };
  pos.copy(f.end);
  return { ground: true, fell: true, n: f.n };
}
const inZone = (z, p) => z && p.x >= z.min.x && p.x <= z.max.x && p.y + 8 >= z.min.y && p.y <= z.max.y && p.z >= z.min.z && p.z <= z.max.z;
function walk(name, pts) {
  const pos = V(...pts[0]);
  const site = { A: null, B: null };
  pos.y += 4;
  const st = groundTrace(pos, 400);
  if (!st.hit) return { name, ok: false, why: `start ${pts[0]} not above floor` };
  pos.copy(st.end);
  if (trace(pos, pos).startSolid) return { name, ok: false, why: `start ${pts[0]} inside solid` };
  let dist = 0, ticks = 0, falls = 0, steep = 0, maxDrop = 0;
  for (let i = 1; i < pts.length; i++) {
    const tgt = V(...pts[i]);
    let best = Infinity, since = 0;
    for (;;) {
      const dx = tgt.x - pos.x, dz = tgt.z - pos.z, d = Math.hypot(dx, dz);
      if (d < 12) break;
      const wish = new THREE.Vector3(dx / d * SPEED, 0, dz / d * SPEED);
      const before = pos.clone();
      const r = move(pos, wish);
      ticks++;
      if (r.void) return { name, ok: false, why: `fell into the VOID near ${src(before)}` };
      if (r.fell && before.y - pos.y > 40) { falls++; maxDrop = Math.max(maxDrop, before.y - pos.y); }
      if (r.n && r.n.y < 0.7) steep++;
      dist += Math.hypot(pos.x - before.x, pos.z - before.z);
      for (const k of ['A', 'B']) if (site[k] == null && inZone(map.bombsites[k], pos)) site[k] = +(ticks * DT).toFixed(1);
      if (d < best - 0.5) { best = d; since = 0; } else if (++since > 96) {
        return { name, ok: false, why: `stuck at ${src(pos)} heading to waypoint ${i} ${JSON.stringify(pts[i])} (${Math.round(d)}u away)` };
      }
      if (ticks > 64 * 120) return { name, ok: false, why: 'timeout' };
    }
    if (VERBOSE) console.log(`  ${name}: reached wp${i} ${JSON.stringify(pts[i])} at ${src(pos)}`);
  }
  return { name, ok: true, site, dist: Math.round(dist), secs: +(ticks * DT).toFixed(1), falls, steep, maxDrop: Math.round(maxDrop), end: src(pos) };
}

// Waypoints in Source coords [x, y, z] (z only seeds the start drop). Spawn centres:
// Raiders (0, -2130), Wardens (0, 1450). Site "arrival" = first step inside the objective zone.
const RSP = [0, -2330, 20], WSP = [0, 1450, 280];
export const ROUTES = {
  // ---- Raiders
  r_west_a: [RSP, [-600, -2100, 0], [-1330, -2080, 0], [-1330, -1500, 0], [-1330, -1000, 0], [-1400, -800, 0], [-1610, -320, 0], [-1610, -150, 0], [-1610, 50, 0]],
  r_mid_plaza: [RSP, [0, -1900, 0], [0, -1500, 0], [220, -1450, 0], [220, -1100, 0], [220, -900, 0], [0, -500, 0]],
  r_mid_roof_a: [RSP, [0, -1900, 0], [0, -1500, 0], [220, -1450, 0], [220, -1100, 0], [220, -900, 0], [-300, -300, 0], [-400, -20, 0], [-700, 30, 0], [-900, 50, 0], [-1080, 150, 0], [-1250, 200, 0]],
  r_mid_dyers_b: [RSP, [0, -1900, 0], [0, -1500, 0], [220, -1450, 0], [220, -1100, 0], [220, -900, 0], [400, -710, 0], [900, -710, 0], [1030, -710, 0], [1030, 120, 0], [1130, 120, 0], [1300, 120, 0]],
  r_east_b: [RSP, [600, -2100, 0], [1250, -2080, 0], [1250, -1500, 0], [1250, -1150, 0], [1600, -1050, 0], [1600, -700, 0], [1600, -220, 0], [1600, -100, 0]],
  r_tower: [RSP, [0, -1900, 0], [0, -1500, 0], [220, -1450, 0], [220, -1100, 0], [220, -900, 0], [180, -350, 0], [375, -350, 0]],
  // ---- Wardens
  w_a: [WSP, [-600, 1380, 0], [-1400, 1380, 0], [-1400, 1150, 0], [-1400, 1050, 0], [-1520, 950, 0], [-1520, 700, 0], [-1560, 640, 0], [-1560, 450, 0], [-1450, 350, 0]],
  w_b: [WSP, [450, 1250, 0], [1420, 1250, 0], [1420, 1000, 0], [1420, 780, 0], [1550, 600, 0], [1550, 520, 0], [1550, 400, 0]],
  w_mid: [WSP, [-200, 1250, 0], [-200, 1000, 0], [-200, 650, 0], [-200, 250, 0], [-100, -300, 0]],
  w_tower: [WSP, [-200, 1250, 0], [-200, 1000, 0], [-200, 650, 0], [-200, 200, 0], [180, -350, 0], [375, -350, 0]],
  // ---- rotations / site traversals
  a_terraces_up: [[-1600, 100, 110], [-1575, 450, 0], [-1575, 670, 0], [-1375, 710, 0], [-1375, 910, 0], [-1400, 1050, 0], [-1400, 1200, 0], [-1400, 1380, 0]],
  a_loggia: [[-1600, 100, 110], [-1575, 450, 0], [-1575, 670, 0], [-1125, 750, 0], [-1125, 1050, 0]],
  b_through: [[1600, -800, 70], [1600, -220, 0], [1550, -100, 0], [1550, 400, 0], [1550, 520, 0], [1550, 650, 0], [1420, 780, 0], [1420, 1100, 0]],
  b_west_door: [[1600, 150, 70], [1500, 100, 0], [1250, 100, 0], [1130, 120, 0], [1030, 120, 0], [1030, -710, 0], [900, -710, 0], [500, -710, 0], [0, -600, 0]],
  dyers_back: [[1030, -500, 70], [1030, -710, 0], [880, -710, 0], [400, -710, 0]],
};

// one-way checks: the Rooftops must NOT be reachable from A (the drop is one-way)
const ONE_WAY = { a_to_roof: [[-1150, 50, 110], [-900, 50, 0]], wadi_to_ford_far: [[-1300, -2120, 20], [-1700, -2120, 0]] };

let fails = 0;
console.log(`qasr: built in ${buildMs} ms, ${map.stats.brushes} brushes, ${map.walkable.length / 9} walkable tris, ${map.stats.props} props`);
const res = {};
for (const [name, pts] of Object.entries(ROUTES)) {
  if (ONLY && name !== ONLY) continue;
  const r = walk(name, pts);
  res[name] = r;
  if (!r.ok) fails++;
  const enter = r.ok ? ['A', 'B'].filter((k) => r.site[k] != null).map((k) => ` enters ${k} at ${r.site[k]}s`).join('') : '';
  console.log(r.ok ? `PASS ${name.padEnd(16)} ${String(r.dist).padStart(5)}u  ${String(r.secs).padStart(5)}s @250 (${(r.dist / 215).toFixed(1)}s @215)  drops:${r.falls}${r.maxDrop ? ` (max ${r.maxDrop}u)` : ''} steep:${r.steep}${enter}` : `FAIL ${name.padEnd(16)} ${r.why}`);
}
if (!ONLY) for (const [name, pts] of Object.entries(ONE_WAY)) {
  const r = walk(name, pts);
  const blocked = !r.ok;
  if (!blocked) fails++;
  console.log(blocked ? `PASS ${name.padEnd(16)} blocked as intended` : `FAIL ${name.padEnd(16)} should be one-way but was walkable`);
}
if (!ONLY && res.r_west_a?.ok && res.w_a?.ok && res.r_east_b?.ok && res.w_b?.ok) {
  const gap = (w, r, k) => `Wardens enter ${k} at ${w.site[k]}s, Raiders at ${r.site[k]}s -> gap ${(r.site[k] - w.site[k]).toFixed(1)}s`;
  console.log(`timing A (main): ${gap(res.w_a, res.r_west_a, 'A')}`);
  if (res.r_mid_roof_a?.ok) console.log(`timing A (roof drop): ${gap(res.w_a, res.r_mid_roof_a, 'A')}`);
  console.log(`timing B (main): ${gap(res.w_b, res.r_east_b, 'B')}`);
  if (res.r_mid_dyers_b?.ok) console.log(`timing B (Dyers' Lane): ${gap(res.w_b, res.r_mid_dyers_b, 'B')}`);
  if (res.r_mid_plaza?.ok && res.w_mid?.ok) console.log(`timing mid: Wardens ${res.w_mid.secs}s, Raiders ${res.r_mid_plaza.secs}s`);
  if (res.r_tower?.ok && res.w_tower?.ok) console.log(`timing tower ledge: Wardens ${res.w_tower.secs}s, Raiders ${res.r_tower.secs}s`);
}

let badSpawns = 0;
for (const [team, list] of Object.entries(map.spawns)) for (const sp of list) {
  const p = sp.pos.clone(); p.y += 2;
  const tr = trace(p, p);
  const g = groundTrace(p, 40);
  if (tr.startSolid || !g.hit) { badSpawns++; console.log(`BAD SPAWN ${team} ${src(sp.pos)} ${tr.startSolid ? 'in solid' : 'no floor'}`); }
}
console.log(`spawns: ${map.spawns.T.length} Raiders, ${map.spawns.CT.length} Wardens, bad ${badSpawns}`);
if (badSpawns) fails++;

// void probe: every walkable triangle must have solid floor under it
let probes = 0, leaks = 0;
const W = map.walkable;
const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3();
for (let i = 0; i < W.length; i += 9) {
  A.set(W[i], W[i + 1], W[i + 2]); B.set(W[i + 3], W[i + 4], W[i + 5]); C.set(W[i + 6], W[i + 7], W[i + 8]);
  const n = Math.max(1, Math.ceil(Math.max(A.distanceTo(B), B.distanceTo(C), C.distanceTo(A)) / 48));
  for (let a = 0; a <= n; a++) for (let b = 0; a + b <= n; b++) {
    const u = (a + 0.33) / (n + 1), v = (b + 0.33) / (n + 1), w = 1 - u - v;
    if (w < 0) continue;
    const p = new THREE.Vector3().addScaledVector(A, u).addScaledVector(B, v).addScaledVector(C, w);
    p.y += 40;
    const tr = col.rayTrace(p, new THREE.Vector3(p.x, p.y - 2000, p.z), 1);
    probes++;
    if (tr.fraction >= 1) { leaks++; if (VERBOSE) console.log('  leak at', src(p)); }
  }
}
console.log(`void probes: ${probes}, leaks: ${leaks}`);
process.exit(fails || leaks ? 1 : 0);
