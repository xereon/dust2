// Qasr ground-level storytelling, run as a kit decorator after the facade pass (decor.js):
// scanned or procedural clutter at stall bases, pots on balconies, sand banked in every inside
// corner, extra sagging cables and laundry, pre-placed scorch marks, and hero clutter so every
// gameplay pose has a lived-in foreground. Every stream here is its own (seeded per item), so
// nothing shifts the facade plan, and nothing here has collision (routes are never blocked).
import * as THREE from 'three';
import { rng } from '../../core/mathx.js';
import { CALLOUTS } from './layout.js';
import { WEAR } from '../props/tex.js';

const NC = { noCol: true };
/** Place a scanned model (instanced) or, if it did not load, its procedural stand-in. */
export function hero(K, id, pos, yaw = 0, scale = 1, fb = null) {
  if (K.inst?.place(id, pos, yaw, scale)) { (K.assetLog ||= []).push([id, pos[0], pos[1]]); return true; }
  if (fb) fb();
  return false;
}
const FALLBACK = {
  wicker_basket_01: (K, p, y) => K.prop('basket', [11, 6, 'lemon'], p, y, null, NC),
  wicker_basket_02: (K, p, y) => K.prop('basket', [8, 9, 'olive'], p, y, null, NC),
  wooden_crate_02: (K, p, y) => K.prop('crate', [[46, 20, 18], 1], p, y, null, NC),
  plastic_crate_03: (K, p, y) => K.prop('crate', [[19, 14, 11], 0], p, y, null, NC),
  cardboard_box_01: (K, p, y) => K.prop('crate', [[15, 20, 14], 2], p, y, null, NC),
  planter_pot_clay: (K, p, y) => K.prop('urn', [2], p, y, null, NC),
  ceramic_vase_03: (K, p, y) => K.prop('urn', [1], p, y, null, NC),
  wooden_bucket_01: (K, p, y) => K.prop('urn', [0], p, y, null, NC),
  wooden_stool_01: (K, p, y) => K.prop('crate', [[16, 16, 17], 3], p, y, null, NC),
};
const put = (K, id, p, yaw, s = 1) => hero(K, id, p, yaw, s, () => FALLBACK[id]?.(K, p, yaw));

/** Floor height of the flat region under (x, y), or null (sloped, stairs or outside). */
function floorZ(K, x, y) {
  for (const R of K.regions) {
    if (x < R.minx || x > R.maxx || y < R.miny || y > R.maxy || R.o.stairOf) continue;
    const P = R.pts; let inside = false;
    for (let i = 0, j = P.length - 1; i < P.length; j = i++) if ((P[i].y > y) !== (P[j].y > y) && x < (P[j].x - P[i].x) * (y - P[i].y) / (P[j].y - P[i].y) + P[i].x) inside = !inside;
    if (!inside) continue;
    if (R.o.rooftop) return null;
    if (R.zmax - R.zmin < 1) return R.zmin;
    // a ramp: least-squares plane through the outline (exact for the zx / zy ramps)
    let sx = 0, sy = 0, sz = 0, sxx = 0, syy = 0, sxy = 0, sxz = 0, syz = 0; const n = P.length;
    for (const q of P) { sx += q.x; sy += q.y; sz += q.z; sxx += q.x * q.x; syy += q.y * q.y; sxy += q.x * q.y; sxz += q.x * q.z; syz += q.y * q.z; }
    const mxv = sx / n, myv = sy / n, mzv = sz / n;
    const cxx = sxx / n - mxv * mxv, cyy = syy / n - myv * myv, cxy = sxy / n - mxv * myv, cxz = sxz / n - mxv * mzv, cyz = syz / n - myv * mzv;
    const det = cxx * cyy - cxy * cxy; if (Math.abs(det) < 1e-6) return null;
    const ga = (cxz * cyy - cyz * cxy) / det, gb = (cyz * cxx - cxz * cxy) / det;
    const zf = (qx, qy) => mzv + ga * (qx - mxv) + gb * (qy - myv);
    if (P.some((q) => Math.abs(zf(q.x, q.y) - q.z) > 2)) return null;
    return zf(x, y);
  }
  return null;
}
function orientUp(P) {
  let nz = 0; for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length]; nz += (a[0] - b[0]) * (a[1] + b[1]); }
  return nz < 0 ? P.slice().reverse() : P;
}
function raySeg(px, py, dx, dy, ax, ay, bx, by) {
  const ex = bx - ax, ey = by - ay, den = dx * ey - dy * ex;
  if (Math.abs(den) < 1e-9) return null;
  const t = ((ax - px) * ey - (ay - py) * ex) / den, u = ((ax - px) * dy - (ay - py) * dx) / den;
  return u < 0 || u > 1 || t <= 0 ? null : { t, u };
}

export function clutter(K, walls) {
  const st = { stall: 0, balcony: 0, corners: 0, cables: 0, laundry: 0, scorch: 0 };
  const outdoor = (w) => !w.header && w.e && w.R.ceil == null && w.R.o.nav !== false && !/^(polished|zellige|tile)/.test(w.R.o.mat || '');

  // ---- stall bases: baskets, crates and boxes at the front corners of every market stall
  for (const o of [...K.propRoot.children]) {
    if (o.userData?.prop !== 'stall') continue;
    const yaw = o.rotation.y, c = Math.cos(yaw), s = Math.sin(yaw);
    const r = rng((Math.round(o.position.x) * 73856093 ^ Math.round(o.position.z) * 19349663) >>> 0);
    // stall footprint (local half width / depth) from its world box and yaw (axis-aligned)
    const B = new THREE.Box3().setFromObject(o), sz = B.getSize(new THREE.Vector3());
    const swap = Math.abs(s) > 0.7;
    const hw = (swap ? sz.z : sz.x) / 2, hd = (swap ? sz.x : sz.z) / 2;
    const z = o.position.y;
    const at = (lx, lz) => [o.position.x + lx * c + lz * s, -(o.position.z - lx * s + lz * c), z];
    const sets = [['wicker_basket_01', 1.25], ['wicker_basket_02', 1.3], ['wooden_crate_02', 0.75], ['plastic_crate_03', 1.1], ['cardboard_box_01', 1.1], ['wooden_bucket_01', 1]];
    for (const side of [-1, 1]) {
      if (r() < 0.2) continue;
      const [id, sc] = sets[Math.floor(r() * sets.length)];
      put(K, id, at(side * (hw - 10 - r() * 8), hd + 9 + r() * 5), yaw * 180 / Math.PI + (r() - 0.5) * 40, sc);
      if (id === 'plastic_crate_03' && r() < 0.5) put(K, id, [...at(side * (hw - 12), hd + 11).slice(0, 2), z + 11], yaw * 180 / Math.PI + (r() - 0.5) * 20, sc);
      st.stall++;
    }
  }

  // ---- pots on balconies (about half of them)
  for (const bl of K.balconies || []) {
    const r = rng((Math.round(bl.a[0] * 13 + bl.a[1] * 7) >>> 0) + 3);
    if (r() < 0.45) continue;
    const pick = r();
    const P = (t) => [bl.a[0] + (bl.b[0] - bl.a[0]) * t, bl.a[1] + (bl.b[1] - bl.a[1]) * t, bl.z];
    if (pick < 0.5) K.prop('plant', [r() < 0.5 ? 0 : 2], P(0.15 + r() * 0.2), r() * 360, null, NC);
    else put(K, 'planter_pot_clay', P(0.2 + r() * 0.2), r() * 360, 1.4);
    if (r() < 0.5) K.prop('plant', [0], P(0.7 + r() * 0.15), r() * 360, null, NC);
    st.balcony++;
  }

  // ---- sand banked into every inside corner of the open streets
  const ends = new Map();
  const key = (p) => `${Math.round(p.x / 4)},${Math.round(p.y / 4)}`;
  const W = walls.filter((w) => outdoor(w) && (w.thick ?? 64) >= 40 && w.top - Math.max(w.zfA, w.zfB) > 60);
  for (const w of W) for (const [p, zf] of [[w.A, w.zfA], [w.B, w.zfB]]) { const k = key(p); if (!ends.has(k)) ends.set(k, []); ends.get(k).push({ w, p, zf }); }
  const doneC = new Set();
  for (const [k, list] of ends) {
    if (list.length < 2 || doneC.has(k)) continue;
    for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
      const a = list[i], b = list[j];
      if (a.w === b.w || doneC.has(k) || Math.abs(a.zf - b.zf) > 2) continue;
      const dir = (e) => { const w = e.w, L = Math.hypot(w.B.x - w.A.x, w.B.y - w.A.y), s = e.p === w.A ? 1 : -1; return [s * (w.B.x - w.A.x) / L, s * (w.B.y - w.A.y) / L]; };
      const da = dir(a), db = dir(b), ma = [-a.w.nx, -a.w.ny], mb = [-b.w.nx, -b.w.ny];
      if (da[0] * mb[0] + da[1] * mb[1] < 0.5 || db[0] * ma[0] + db[1] * ma[1] < 0.5) continue;   // not concave
      doneC.add(k);
      const r = rng((Math.round(a.p.x) * 92837111 ^ Math.round(a.p.y) * 689287499) >>> 0);
      const z = a.zf, r1 = 45 + r() * 60, r2 = 45 + r() * 60, h = 12 + r() * 16, n = 6;
      const px = a.p.x, py = a.p.y;
      const apex = [px + (da[0] + db[0]) * 2, py + (da[1] + db[1]) * 2, z + h];
      const arc = [];
      for (let q = 0; q <= n; q++) {
        const t = q / n, vx = da[0] * (1 - t) + db[0] * t, vy = da[1] * (1 - t) + db[1] * t, l = Math.hypot(vx, vy) || 1;
        const rr = (r1 * (1 - t) + r2 * t) * (0.85 + 0.3 * Math.sin(t * Math.PI) * (0.6 + 0.4 * r()));
        arc.push([px + vx / l * rr, py + vy / l * rr, z + 0.3]);
      }
      // the mound: a fan from the corner apex, plus a soft shoulder ring half way down
      const mid = arc.map(([x, y]) => [px + (x - px) * 0.5 + (da[0] + db[0]) * 1, py + (y - py) * 0.5 + (da[1] + db[1]) * 1, z + h * 0.55]);
      for (let q = 0; q < n; q++) {
        K.poly('sand_floor', orientUp([apex, mid[q], mid[q + 1]]), { col: 1.03 });
        K.poly('sand_floor', orientUp([mid[q], arc[q], arc[q + 1], mid[q + 1]]), { col: 1.02 });
      }
      st.corners++;
    }
  }

  // ---- extra cables sagging between facades, and a few more washing lines
  const segs = walls.filter((w) => !w.header && w.e);
  let nCab = 0, nLau = 0;
  for (const w of W) {
    if (nCab >= 34) break;
    const L = Math.hypot(w.B.x - w.A.x, w.B.y - w.A.y), zf = Math.max(w.zfA, w.zfB);
    if (L < 140 || w.top - zf < 230) continue;
    const r = rng((Math.round(w.A.x * 31 + w.A.y * 17 + w.top) >>> 0) + 991);
    if (r() > 0.3) continue;
    const ux = (w.B.x - w.A.x) / L, uy = (w.B.y - w.A.y) / L, mx = -w.nx, my = -w.ny;
    const d = L * (0.2 + 0.6 * r()), px = w.A.x + ux * d + mx * 1.5, py = w.A.y + uy * d + my * 1.5;
    let best = null;
    for (const s of segs) { if (s === w) continue; const t = raySeg(px, py, mx, my, s.A.x, s.A.y, s.B.x, s.B.y); if (t && (!best || t.t < best.t)) best = { ...t, s }; }
    if (!best || best.t < 150 || best.t > 900) continue;
    const top = Math.min(w.top, best.s.top), qz = best.s.zfA + (best.s.zfB - best.s.zfA) * best.u;
    const z = top - 70 - r() * 70;
    if (z - Math.max(zf, qz) < 185) continue;
    const a = [px, z, -py], b = [px + mx * best.t, z - 10 + r() * 20, -(py + my * best.t)];
    if (nLau < 3 && best.t < 380 && r() < 0.5) {
      const zl = Math.min(z, Math.max(zf, qz) + 205 + r() * 30);
      K.prop('clothLine', [best.t - 8, 'laundry', 12, 40 + nLau], [px + mx * best.t / 2, py + my * best.t / 2, zl], Math.atan2(my, mx) * 180 / Math.PI, null, NC);
      nLau++;
      continue;
    }
    K.prop('wireSpan', [a, b, 34 + best.t * 0.07], [0, 0, 0], 0, null, NC);
    if (r() < 0.5) K.prop('wireSpan', [[a[0], a[1] - 7, a[2]], [b[0], b[1] - 9, b[2]], 40 + best.t * 0.08], [0, 0, 0], 0, null, NC);
    nCab++;
  }
  st.cables = nCab; st.laundry = nLau;

  // ---- scorch marks and oil stains on the floors where the fights happen
  const HOTS = CALLOUTS.filter((c) => ['fountain_gate', 'a_court', 'loggia', 'gatehouse', 'plaza', 'tower', 'dyers', 'dye_alley', 'porch', 'spice', 'caravan', 'citadel', 'olive_yard', 'awnings', 'potters', 'wadi', 'tank_lane'].includes(c[0]));
  for (const c of HOTS) {
    const r = rng(c[0].split('').reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) >>> 0, 7));
    const n = 1 + (r() < 0.5 ? 1 : 0);
    for (let q = 0, tries = 0; q < n && tries < 12; tries++) {
      const x = c[1] + (c[4] - c[1]) * (0.15 + 0.7 * r()), y = c[2] + (c[5] - c[2]) * (0.15 + 0.7 * r());
      const z = floorZ(K, x, y);
      if (z == null) continue;
      const k = r();
      const cell = k < 0.8 ? WEAR.scorch[Math.floor(r() * 2)] : WEAR.oil, sz = Math.round(cell === WEAR.oil ? 40 + r() * 24 : 60 + r() * 50);
      K.prop('wear', [cell, sz, sz, true, Math.round(r() * 24) * 15], [x, y, z], 0, null, NC);
      q++; st.scorch++;
    }
  }
  K.clutterStats = st;
}

/** Hero clutter framed by the gameplay poses (scanned where it loaded). [id, x, y, z, yaw, scale] */
export const HERO_CLUTTER = [
  // Wadi spawn: a fisherman's corner by the ford
  ['wooden_crate_02', 520, -2340, 0, 15, 0.8], ['wicker_basket_02', 560, -2300, 0, 0, 1.3], ['wooden_bucket_01', 470, -2310, 0, 40, 1],
  // Potters' Row
  ['ceramic_vase_03', -1478, -1600, null, 0, 2.2], ['ceramic_vase_03', -1474, -1585, null, 60, 1.8], ['wooden_bucket_01', -1200, -1420, null, 10, 1],
  // Plaza
  ['wooden_stool_01', -60, -560, 128, 20, 1], ['wooden_stool_01', -20, -585, 128, 70, 1], ['plastic_crate_03', 160, -700, 128, 5, 1.1], ['cardboard_box_01', 190, -690, 128, 30, 1.2],
  // Dye Alley / Dyers' Lane
  ['wooden_bucket_01', 1060, -600, null, 0, 1.1], ['plastic_crate_03', 700, -650, null, 80, 1.1],
  // Awnings
  ['wicker_basket_01', 1180, -1700, null, 90, 1.3], ['cardboard_box_01', 1340, -1560, null, 15, 1.2],
  // Plaza west: a cafe corner and a stall's spill-over by the west facades
  ['wooden_stool_01', -280, -300, null, 10, 1], ['wooden_stool_01', -248, -338, null, 75, 1], ['planter_pot_clay', -240, -250, null, 0, 1.6],
  ['wooden_bucket_01', -200, -620, null, 30, 1], ['cardboard_box_01', -262, -600, null, 12, 1.2], ['wicker_basket_02', -300, -412, null, 0, 1.3],
  // A hero terrace
  ['planter_pot_clay', -1820, 1000, null, 0, 1.7], ['planter_pot_clay', -1880, 960, null, 0, 1.4], ['ceramic_vase_03', -1750, 1050, null, 20, 2.2],
  ['wooden_stool_01', -1700, 1120, null, 40, 1], ['wooden_bucket_01', -1905, 1110, null, 0, 1],
  // Wadi spawn edges (riverbank)
  ['wooden_crate_02', -420, -2500, null, 80, 0.8], ['wicker_basket_01', -380, -2560, null, 10, 1.3], ['wooden_bucket_01', 300, -2560, null, 0, 1.1],
  ['ceramic_vase_03', 335, -2500, null, 0, 2], ['cardboard_box_01', 410, -2470, null, 25, 1.2],
  // Citadel court
  ['wooden_crate_02', 420, 1560, 256, 90, 0.85], ['wooden_bucket_01', -170, 1580, 256, 0, 1],
];
/** Procedural foreground pieces (no collision). [name, args, x, y, yaw] */
export const PROC_CLUTTER = [
  ['bench', [56], -420, -280, 0], ['sacks', [3, true, 21], -330, -470, 0], ['lantern', [36], -440, -330, 0], ['plant', [2], -420, -200, 0],
  ['sacks', [2, false, 5], -1790, 1030, 0], ['jerrycan', [1], -1760, 980, 30], ['plant', [0], -1850, 1080, 0],
  ['jerrycan', [0], 380, 1580, 20], ['sacks', [3, false, 9], 330, 1590, 0], ['plant', [2], -330, 1560, 0],
  ['jerrycan', [1], -470, -2470, 60], ['sacks', [2, true, 13], 450, -2520, 0],
];
export function heroClutter(K) {
  for (const [name, args, x, y, yaw] of PROC_CLUTTER) {
    const z = floorZ(K, x, y);
    if (z == null) { (K.heroSkipped ||= []).push(name + '@' + x + ',' + y); continue; }
    K.prop(name, args, [x, y, z], yaw, null, NC);
  }
  for (const [id, x, y, z0, yaw, s] of HERO_CLUTTER) {
    const z = z0 ?? floorZ(K, x, y);
    if (z == null) { (K.heroSkipped ||= []).push(id + '@' + x + ',' + y); continue; }
    put(K, id, [x, y, z], yaw, s);
  }
}
