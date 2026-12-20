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

  // (floor scorch / oil decals were removed in round 7: they read as black holes or oil)
  K.clutterStats = st;
}

/** Hero clutter framed by the gameplay poses (scanned where it loaded). [id, x, y, z, yaw, scale] */
export const HERO_CLUTTER = [
  // Wadi spawn: a fisherman's corner by the ford
  ['wooden_crate_02', 520, -2340, 0, 15, 0.8], ['wicker_basket_02', 560, -2300, 0, 0, 1.3], ['wooden_bucket_01', 470, -2310, 0, 40, 1],
  // Potters' Row
  ['wooden_bucket_01', -1200, -1420, null, 10, 1],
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
  // (kept to the north and west wall feet: the terrace is a power position, its sightline stays clear)
  ['planter_pot_clay', -1560, 1088, null, 0, 1.7], ['planter_pot_clay', -1520, 1090, null, 0, 1.4],
  ['wooden_stool_01', -1640, 1084, null, 40, 1], ['wooden_bucket_01', -1888, 930, null, 0, 1],
  // Wadi spawn edges (riverbank)
  ['wooden_crate_02', -420, -2500, null, 80, 0.8], ['wicker_basket_01', -380, -2560, null, 10, 1.3], ['wooden_bucket_01', 300, -2560, null, 0, 1.1],
  ['cardboard_box_01', 410, -2470, null, 25, 1.2],
  // Citadel court
  ['wooden_crate_02', 420, 1560, 256, 90, 0.85], ['wooden_bucket_01', -170, 1580, 256, 0, 1],
];
/** Procedural foreground pieces (no collision). [name, args, x, y, yaw] */
export const PROC_CLUTTER = [
  ['bench', [56], -420, -280, 0], ['sacks', [3, true, 21], -330, -470, 0], ['lantern', [36], -440, -330, 0], ['plant', [2], -420, -200, 0],
  ['sacks', [2, false, 5], -1450, 1084, 0], ['jerrycan', [1], -1888, 880, 30], ['plant', [0], -1600, 1088, 0],
  // clay jars (the white scanned vase read as untextured; these are the authored clay urns)
  ['urn', [1], -1478, -1600, 0], ['urn', [1], -1474, -1582, 60], ['urn', [0], 335, -2500, 0],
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

/** Breaking up the box massing, render-only (map_roofdetail): stone quoins or eroded plaster on
 *  convex street corners, and broken, stepped parapets along the tops of street walls. Nothing
 *  here has collision; parapets keep clear of every walkable rooftop. */
export function massing(K, walls) {
  const st = { quoins: 0, erodedCorners: 0, parapets: 0 };
  const outdoor = (w) => !w.header && w.e && w.R.ceil == null && w.R.o.nav !== false && !w.R.o.stairOf && !/^(polished|zellige|tile)/.test(w.R.o.mat || '') && (w.thick ?? 64) >= 40;
  const W = walls.filter((w) => outdoor(w) && w.top - Math.max(w.zfA, w.zfB) > 150);
  const key = (p) => `${Math.round(p.x / 4)},${Math.round(p.y / 4)}`;
  const ends = new Map();
  for (const w of W) for (const [p, zf] of [[w.A, w.zfA], [w.B, w.zfB]]) { const k = key(p); if (!ends.has(k)) ends.set(k, []); ends.get(k).push({ w, p, zf }); }
  const dir = (e) => { const w = e.w, L = Math.hypot(w.B.x - w.A.x, w.B.y - w.A.y), s = e.p === w.A ? 1 : -1; return [s * (w.B.x - w.A.x) / L, s * (w.B.y - w.A.y) / L]; };
  const done = new Set();
  const yawOf = (m) => Math.atan2(m[0], -m[1]) * 180 / Math.PI;
  /** Treat one convex arris at (px, py): faces run along da (normal ma) and db (normal mb). */
  const corner = (px, py, z0, top, da, ma, db, mb, capLen = 999) => {
    if (top - z0 < 140) return;
    const r = rng((Math.round(px) * 2654435761 ^ Math.round(py) * 40503) >>> 0);
    if (r() < 0.38) {
      // stone quoins: alternating long / short blocks, 1.6u proud, up to ~2/3 of the corner
      const zTop = z0 + Math.min(top - z0 - 30, 150 + r() * 120);
      let alt = r() < 0.5 ? 0 : 1;
      for (let z = z0 + 2; z + 16 < zTop; z += 21) {
        const la = alt ? 26 : 15, lb = Math.min(capLen - 2, alt ? 15 : 26);
        const tone = 0.86 + 0.1 * r();
        for (const [d, m, l] of [[da, ma, la], [db, mb, lb]]) {
          if (l < 6) continue;
          K.slab([px + m[0] * 0.8, py + m[1] * 0.8], [px + d[0] * l + m[0] * 0.8, py + d[1] * l + m[1] * 0.8], z, z + 19, 1.6, 'stone_block', { col: false, color: tone });
        }
        alt ^= 1;
      }
      st.quoins++;
    } else {
      // eroded arris: plaster knocked off both faces at the corner, stone or brick showing
      const n = 1 + (r() < 0.6 ? 1 : 0);
      for (let q = 0; q < n; q++) {
        const z = z0 + 20 + r() * Math.max(10, Math.min(260, top - z0 - 80)), wd = Math.round(26 + r() * 22), ht = Math.round(wd * (0.8 + 0.6 * r()));
        const cell = r() < 0.6 ? WEAR.stone : WEAR.brick, rot = Math.round(r() * 8) * 45;
        for (const [d, m, cl] of [[da, ma, 999], [db, mb, capLen]]) {
          const ww = Math.min(wd, cl * 1.4);
          K.prop('wear', [cell, Math.round(ww), ht, false, rot], [px + d[0] * ww * 0.32, py + d[1] * ww * 0.32, z], yawOf(m), null, NC);
        }
      }
      st.erodedCorners++;
    }
  };
  for (const [k, list] of ends) {
    if (list.length < 2 || done.has(k)) continue;
    for (let i = 0; i < list.length && !done.has(k); i++) for (let j = i + 1; j < list.length && !done.has(k); j++) {
      const a = list[i], b = list[j];
      if (a.w === b.w || Math.abs(a.zf - b.zf) > 140) continue;
      const da = dir(a), db = dir(b), ma = [-a.w.nx, -a.w.ny], mb = [-b.w.nx, -b.w.ny];
      // convex street corner: each wall runs away from the other's street side
      if (da[0] * mb[0] + da[1] * mb[1] > -0.5 || db[0] * ma[0] + db[1] * ma[1] > -0.5) continue;
      done.add(k);
      corner(a.p.x, a.p.y, Math.max(a.zf, b.zf), Math.min(a.w.top, b.w.top), da, ma, db, mb);
    }
  }
  // free wall ends standing above their neighbours (the kit closes them with an end cap): the
  // arris between the street face and the cap is the building corner seen from a junction
  const all = new Map();
  for (const w of walls) for (const p of [w.A, w.B]) { const k2 = key(p); if (!all.has(k2)) all.set(k2, []); all.get(k2).push(w); }
  for (const w of W) {
    if (!w.cap) continue;
    for (const end of [0, 1]) {
      const P = end ? w.B : w.A, zf = end ? w.zfB : w.zfA;
      let adj = zf;
      for (const q of all.get(key(P)) || []) if (q !== w) adj = Math.max(adj, q.top);
      if (w.top - adj < 140) continue;
      const k2 = 'e' + key(P); if (done.has(k2)) continue; done.add(k2);
      const dx = w.B.x - w.A.x, dy = w.B.y - w.A.y, l = Math.hypot(dx, dy) || 1;
      const d = end ? [dx / l, dy / l] : [-dx / l, -dy / l];
      corner(P.x, P.y, adj, w.top, [-d[0], -d[1]], [-w.nx, -w.ny], [w.nx, w.ny], d, Math.min(w.cap, 60));
    }
  }
  // ---- broken / stepped parapets along street wall tops (never next to a walkable roof)
  const roofs = K.regions.filter((R) => R.o.rooftop || R.o.roofWalk);
  for (const w of W) {
    const L = Math.hypot(w.B.x - w.A.x, w.B.y - w.A.y);
    if (L < 80) continue;
    const r = rng((Math.round(w.A.x * 3 + w.A.y * 5 + w.top) >>> 0) + 4242);
    if (r() > 0.55) continue;
    const near = roofs.some((R) => Math.max(R.minx - 60, Math.min(w.A.x, w.B.x)) <= Math.min(R.maxx + 60, Math.max(w.A.x, w.B.x)) && Math.max(R.miny - 60, Math.min(w.A.y, w.B.y)) <= Math.min(R.maxy + 60, Math.max(w.A.y, w.B.y)) && Math.abs(R.zmax - w.top) < 120);
    if (near) continue;
    const ux = (w.B.x - w.A.x) / L, uy = (w.B.y - w.A.y) / L, mx = -w.nx, my = -w.ny;
    const at = (d, off) => [w.A.x + ux * d + mx * off, w.A.y + uy * d + my * off];
    const mat = w.mat || 'plaster_white', t = 9;
    let d = r() * 40;
    while (d < L - 20) {
      const len = Math.min(L - d, 50 + r() * 130), kind = r();
      if (kind < 0.3) { d += len; continue; }                       // plain coping here
      const h = kind < 0.6 ? 10 + r() * 6 : kind < 0.85 ? 18 + r() * 8 : 28 + r() * 10;
      const tone = 0.9 + 0.08 * r();
      // the run, set back so its street face is flush with the wall face below
      K.slab(at(d, -t / 2 + 0.4), at(d + len, -t / 2 + 0.4), w.top, w.top + h, t, mat, { col: false, color: tone });
      // chipped top: a couple of bites out of it (lower blocks) and a crumbled end
      for (let b = 0; b < 2; b++) if (r() < 0.55) {
        const c = d + 8 + r() * Math.max(1, len - 26), bl = 6 + r() * 10, dh = 3 + r() * 5;
        K.slab(at(c, -t / 2 + 0.6), at(c + bl, -t / 2 + 0.6), w.top + h - dh - 0.3, w.top + h - dh, t + 0.4, mat, { col: false, color: tone * 0.9 });
      }
      if (r() < 0.5) K.slab(at(d + len - 6, -t / 2 + 0.4), at(d + len, -t / 2 + 0.4), w.top + h, w.top + h + 3 + r() * 4, t, mat, { col: false, color: tone });
      st.parapets++;
      d += len + 10 + r() * 40;
    }
  }
  K.massingStats = st;
}
