// Qasr far layer: a ring of low-poly 2-4 storey town blocks (parapets, balcony slabs, dark
// windows, water tanks, dishes, antennas) beyond the roof fill, and a full ring of hazy hills:
// a high ridge behind the citadel in the north, lower terraced slopes east and west, and the
// open valley of the wadi to the south. Nothing here collides; everything lands in the shared
// per-material buckets, so it adds only a handful of draw calls.
import { rng } from '../../core/mathx.js';
import { winPane } from './util.js';

const orient = (P, n) => {
  let nx = 0, ny = 0, nz = 0;
  for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length]; nx += (a[1] - b[1]) * (a[2] + b[2]); ny += (a[2] - b[2]) * (a[0] + b[0]); nz += (a[0] - b[0]) * (a[1] + b[1]); }
  return nx * n[0] + ny * n[1] + nz * n[2] < 0 ? P.slice().reverse() : P;
};
const PAD0 = 500, PAD1 = 2100, CELL = 230;
const NOOP = { box() {}, poly() {}, prop() {}, prismSolid() {}, obox() {}, slab() {} };
const noiseLike = (x, y) => 0.5 + 0.25 * Math.sin(x * 2.1 + 1.3) * Math.cos(y * 1.7 + 0.4) + 0.25 * Math.sin((x + y) * 3.3);
/** Low dome on a drum, built from quad rings (no collision). */
function dome(K, cx, cy, z, R, mat) {
  const n = 12, rings = 5, drum = R * 0.35;
  const ring = (k) => { const t = k / rings * Math.PI / 2; return [R * Math.cos(t), z + drum + R * 0.8 * Math.sin(t)]; };
  for (let i = 0; i < n; i++) {
    const a0 = i / n * Math.PI * 2, a1 = (i + 1) / n * Math.PI * 2;
    const c0 = [Math.cos(a0), Math.sin(a0)], c1 = [Math.cos(a1), Math.sin(a1)];
    K.poly('plaster_white', orient([[cx + c0[0] * R, cy + c0[1] * R, z], [cx + c1[0] * R, cy + c1[1] * R, z], [cx + c1[0] * R, cy + c1[1] * R, z + drum], [cx + c0[0] * R, cy + c0[1] * R, z + drum]], [(c0[0] + c1[0]), (c0[1] + c1[1]), 0]), { col: 0.9 });
    for (let k = 0; k < rings; k++) {
      const [ra, za] = ring(k), [rb, zb] = ring(k + 1);
      const Q = [[cx + c0[0] * ra, cy + c0[1] * ra, za], [cx + c1[0] * ra, cy + c1[1] * ra, za], [cx + c1[0] * rb, cy + c1[1] * rb, zb], [cx + c0[0] * rb, cy + c0[1] * rb, zb]];
      if (rb < 0.5) Q.pop();
      K.poly(mat, orient(Q, [(c0[0] + c1[0]) * 0.5, (c0[1] + c1[1]) * 0.5, 0.8]), { col: 0.95 });
    }
  }
}

export function build(K) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const R of K.regions) { x0 = Math.min(x0, R.minx); y0 = Math.min(y0, R.miny); x1 = Math.max(x1, R.maxx); y1 = Math.max(y1, R.maxy); }
  if (!isFinite(x0)) return;
  const r = rng(0x5c71);
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  const inner = (x, y, pad) => x > x0 - pad && x < x1 + pad && y > y0 - pad && y < y1 + pad;
  let nBlocks = 0, nDish = 0;

  // ---- town ring -----------------------------------------------------------------------------
  for (let y = y0 - PAD1; y < y1 + PAD1; y += CELL) for (let x = x0 - PAD1; x < x1 + PAD1; x += CELL) {
    const bx = x, by = y;
    if (inner(bx + CELL / 2, by + CELL / 2, PAD0 + CELL / 2)) continue;
    if (r() < 0.05) continue;                                   // a rare gap / courtyard
    // contiguous town blocks (no comb of free-standing slabs)
    const w = CELL + 1, d = CELL + 1;
    // distance outward from the map: farther rings a little taller so they peek over the roofs
    const out = Math.max(Math.max(x0 - PAD0 - bx, bx - x1 - PAD0), Math.max(y0 - PAD0 - by, by - y1 - PAD0));
    // neighbourhood character: low courtyard houses, mid-rise streets, a few tall blocks
    const hood = noiseLike(bx / 900, by / 900);
    const storeys = Math.max(1, Math.min(5, Math.round(1 + hood * 3 + r() * 1.6 + Math.min(1, out / 1400) - 0.3)));
    const zb = -240, top = 120 + storeys * 105 + Math.round(r() * 2) * 16;
    const mat = r() < 0.6 ? 'plaster_white' : (r() < 0.45 ? 'limewash' : r() < 0.6 ? 'ochre_plaster' : 'adobe');
    const tone0 = 0.86 + 0.1 * r();
    // own stream per block (r above is untouched): +-10% tone, roof finishes, courtyard houses
    const vary = K.flags?.roofDetail !== false;
    const rv0 = rng(((bx * 73856093) ^ (by * 19349663)) >>> 0), rv = vary ? rv0 : () => 0.999;
    const tone = vary ? tone0 * (0.9 + 0.2 * rv()) : tone0;
    const court = vary && storeys <= 3 && rv() < 0.12;
    const KB = court ? NOOP : K;                        // nothing stands over a courtyard
    if (court) {
      const t = 70;
      K.box([bx, by, zb], [bx + w, by + t, top], mat, { col: false, color: tone });
      K.box([bx, by + d - t, zb], [bx + w, by + d, top], mat, { col: false, color: tone });
      K.box([bx, by + t, zb], [bx + t, by + d - t, top], mat, { col: false, color: tone });
      K.box([bx + w - t, by + t, zb], [bx + w, by + d - t, top], mat, { col: false, color: tone });
      const zc = top - 150;
      K.poly('flagstone', [[bx + t, by + t, zc], [bx + w - t, by + t, zc], [bx + w - t, by + d - t, zc], [bx + t, by + d - t, zc]], { col: 0.75, normal: [0, 0, 1] });
      const tc = [bx + w / 2, by + d / 2];
      // a tree crown in the court (dark leafy octagon dome)
      const ring = []; for (let k = 0; k < 8; k++) { const a = k / 8 * Math.PI * 2; ring.push([tc[0] + 42 * Math.cos(a), tc[1] + 42 * Math.sin(a), zc + 60]); }
      for (let k = 0; k < 8; k++) K.poly('plaster_white', orient([ring[k], ring[(k + 1) % 8], [tc[0], tc[1], zc + 95]], [0, 0, 1]), { col: [0.22, 0.3, 0.16] });
    } else K.box([bx, by, zb], [bx + w, by + d, top], mat, { col: false, color: tone });
    // irregular roof lines: a stair hut or a raised room at one corner, broken parapets
    if (vary && !court) {
      if (rv() < 0.45) {
        const hw = 50 + rv() * 40, hd = 50 + rv() * 40, hh = 60 + rv() * 50;
        const hx = rv() < 0.5 ? bx + 12 : bx + w - 12 - hw, hy = rv() < 0.5 ? by + 12 : by + d - 12 - hd;
        K.box([hx, hy, top], [hx + hw, hy + hd, top + hh], mat, { col: false, color: tone * 0.96 });
        K.box([hx - 2, hy - 2, top + hh], [hx + hw + 2, hy + hd + 2, top + hh + 4], 'plaster_trim', { col: false, color: 0.92 });
      }
      if (rv() < 0.4) {
        // a parapet along one or two edges, stepped and bitten, never one straight line
        for (const edge of rv() < 0.5 ? [0] : [0, 1]) {
          let t0 = rv() * 30;
          while (t0 < CELL - 20) {
            const len = 30 + rv() * 80, h = 6 + rv() * 22;
            const [x0e, y0e, x1e, y1e] = edge === 0 ? [bx + t0, by - 1, bx + Math.min(CELL, t0 + len), by + 7] : [bx - 1, by + t0, bx + 7, by + Math.min(CELL, t0 + len)];
            if (rv() > 0.25) K.box([x0e, y0e, top], [x1e, y1e, top + h], mat, { col: false, color: tone });
            t0 += len + rv() * 20;
          }
        }
      }
    }
    const rf = rv();
    if (!court && rf < 0.3) K.poly(rf < 0.18 ? 'concrete_floor' : 'roof_tile', [[bx + 3, by + 3, top + 0.4], [bx + w - 3, by + 3, top + 0.4], [bx + w - 3, by + d - 3, top + 0.4], [bx + 3, by + d - 3, top + 0.4]], { col: 0.82 + 0.16 * rv(), normal: [0, 0, 1] });
    // stepped massing: a set-back upper storey over part of the block
    let top2 = top;
    if (r() < 0.55) {
      const fx0 = bx + w * (r() < 0.5 ? 0 : 0.4), fy0 = by + d * (r() < 0.5 ? 0 : 0.4);
      top2 = top + 90 + Math.round(r()) * 40;
      KB.box([fx0, fy0, top], [fx0 + w * 0.6, fy0 + d * 0.6, top2], mat, { col: false, color: tone * 0.97 });
      KB.box([fx0 - 3, fy0 - 3, top2], [fx0 + w * 0.6 + 3, fy0 + d * 0.6 + 3, top2 + 6], 'plaster_trim', { col: false, color: 0.93 });
      const sw = w * 0.6, sd = d * 0.6, zw = top + 26;
      for (const [ax, ay, ux, uy, nn, L] of [[fx0, fy0 - 0.6, 1, 0, [0, -1, 0], sw], [fx0, fy0 + sd + 0.6, 1, 0, [0, 1, 0], sw], [fx0 - 0.6, fy0, 0, 1, [-1, 0, 0], sd], [fx0 + sw + 0.6, fy0, 0, 1, [1, 0, 0], sd]]) {
        const nw = Math.max(1, Math.floor(L / 60));
        for (let k = 0; k < nw; k++) {
          const m = (k + 0.5) * L / nw;
          const Q = [[ax + ux * (m - 11), ay + uy * (m - 11), zw], [ax + ux * (m + 11), ay + uy * (m + 11), zw], [ax + ux * (m + 11), ay + uy * (m + 11), zw + 40], [ax + ux * (m - 11), ay + uy * (m - 11), zw + 40]];
          winPane(KB, orient(Q, nn), nn);
        }
      }
    }
    // parapet railing (iron posts + rail) on some roofs, a solid rim on others
    if (r() < 0.3) {
      const z0 = top, z1 = top + 30;
      for (const [p0, p1] of [[[bx, by], [bx + w, by]], [[bx + w, by], [bx + w, by + d]], [[bx + w, by + d], [bx, by + d]], [[bx, by + d], [bx, by]]]) {
        const L = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]), n = Math.max(2, Math.round(L / 40));
        for (let i = 0; i <= n; i++) { const t = i / n, px = p0[0] + (p1[0] - p0[0]) * t, py = p0[1] + (p1[1] - p0[1]) * t; K.box([px - 1, py - 1, z0], [px + 1, py + 1, z1], 'metal_beam', { col: false, color: 0.4 }); }
        const lo = [Math.min(p0[0], p1[0]) - 1, Math.min(p0[1], p1[1]) - 1], hi = [Math.max(p0[0], p1[0]) + 1, Math.max(p0[1], p1[1]) + 1];
        K.box([lo[0], lo[1], z1 - 2], [hi[0], hi[1], z1], 'metal_beam', { col: false, color: 0.4 });
      }
    } else if (r() < 0.8) {
      const t = 5, ph = 16 + r() * 10;
      K.box([bx - 2, by - 2, top], [bx + w + 2, by + t, top + ph], mat, { col: false, color: tone });
      K.box([bx - 2, by + d - t, top], [bx + w + 2, by + d + 2, top + ph], mat, { col: false, color: tone });
      K.box([bx - 2, by + t, top], [bx + t, by + d - t, top + ph], mat, { col: false, color: tone });
      K.box([bx + w - t, by + t, top], [bx + w + 2, by + d - t, top + ph], mat, { col: false, color: tone });
    }
    // windows (and balcony slabs) on both faces turned toward the map
    for (const fx of [true, false]) {
    const sgn = fx ? Math.sign(cx - (bx + w / 2)) : Math.sign(cy - (by + d / 2));
    const L = fx ? d : w;
    const nwin = Math.max(1, Math.floor(L / 70));
    for (let s = 0; s < storeys; s++) {
      const zw = 120 + s * 105 + 36;
      if (zw + 46 > top) break;
      for (let k = 0; k < nwin; k++) {
        if (r() < 0.25) continue;
        const m = (k + 0.5) * L / nwin;
        const q = fx
          ? [[sgn > 0 ? bx + w + 0.6 : bx - 0.6, by + m - 12], [sgn > 0 ? bx + w + 0.6 : bx - 0.6, by + m + 12]]
          : [[bx + m - 12, sgn > 0 ? by + d + 0.6 : by - 0.6], [bx + m + 12, sgn > 0 ? by + d + 0.6 : by - 0.6]];
        let P = [[q[0][0], q[0][1], zw], [q[1][0], q[1][1], zw], [q[1][0], q[1][1], zw + 44], [q[0][0], q[0][1], zw + 44]];
        const n = fx ? [sgn, 0, 0] : [0, sgn, 0];
        winPane(K, orient(P, n), n);
      }
      if (s > 0 && r() < 0.45) {
        const m = L * (0.3 + 0.4 * r()), bw = 60;
        const zz = 120 + s * 105 + 20;
        if (fx) { const ex = sgn > 0 ? bx + w : bx - 22; K.box([ex, by + m - bw / 2, zz], [ex + 22, by + m + bw / 2, zz + 6], 'stone_block', { col: false, color: 0.9 }); const rx = sgn > 0 ? ex + 21 : ex; K.box([rx, by + m - bw / 2, zz + 6], [rx + 1.5, by + m + bw / 2, zz + 32], 'metal_grate', { col: false }); }
        else { const ey = sgn > 0 ? by + d : by - 22; K.box([bx + m - bw / 2, ey, zz], [bx + m + bw / 2, ey + 22, zz + 6], 'stone_block', { col: false, color: 0.9 }); const ry = sgn > 0 ? ey + 21 : ey; K.box([bx + m - bw / 2, ry, zz + 6], [bx + m + bw / 2, ry + 1.5, zz + 32], 'metal_grate', { col: false }); }
      }
    }
    }
    // landmarks in the far town: domes (bath-house / market style, not religious), square
    // towers with belvederes, laundry on the roofs
    const kk = r();
    if (kk < 0.05) dome(KB, bx + w / 2, by + d / 2, top, 60 + r() * 30, r() < 0.5 ? 'plaster_white' : 'zellige');
    else if (kk < 0.08) {
      const tw = 56, th = 160 + r() * 200, tx = bx + w * 0.3, ty = by + d * 0.3;
      KB.box([tx, ty, top], [tx + tw, ty + tw, top + th], 'stone_block', { col: false, color: 0.9 });
      for (const [px, py] of [[0, 0], [tw - 10, 0], [tw - 10, tw - 10], [0, tw - 10]]) KB.box([tx + px, ty + py, top + th], [tx + px + 10, ty + py + 10, top + th + 40], 'stone_block', { col: false, color: 0.9 });
      KB.box([tx - 4, ty - 4, top + th + 40], [tx + tw + 4, ty + tw + 4, top + th + 50], 'stone_block', { col: false, color: 0.88 });
    } else if (kk < 0.16) {
      KB.prop('clothLine', [w * 0.6, 'laundry', 8, (bx * 3 + by) | 0], [bx + w / 2, by + d / 2, top + 60], r() * 180);
      for (const s2 of [-1, 1]) KB.box([bx + w / 2 + s2 * w * 0.3 - 1.5, by + d / 2 - 1.5, top], [bx + w / 2 + s2 * w * 0.3 + 1.5, by + d / 2 + 1.5, top + 64], 'metal_beam', { col: false, color: 0.45 });
    }
    // roof clutter
    const k = r();
    const rx = bx + w * (0.25 + 0.5 * r()), ry = by + d * (0.25 + 0.5 * r());
    if (k < 0.18 && nDish < 18) { KB.prop('satelliteDish', [{ roof: true }], [rx, ry, top], Math.atan2(cy - ry, cx - rx) * 180 / Math.PI + 90); nDish++; }
    else if (k < 0.45) {
      const oct = []; for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; oct.push([rx + 18 * Math.cos(a), ry + 18 * Math.sin(a)]); }
      KB.prismSolid(oct, top + 14, top + 46, r() < 0.5 ? 'plaster_white' : 'metal_barrel', { col: false, color: 0.85 });
      KB.box([rx - 16, ry - 16, top], [rx + 16, ry + 16, top + 14], 'metal_beam', { col: false, color: 0.5 });
    } else if (k < 0.6) {
      KB.box([rx - 1.5, ry - 1.5, top], [rx + 1.5, ry + 1.5, top + 120], 'metal_beam', { col: false, color: 0.45 });
      KB.box([rx - 18, ry - 1, top + 90], [rx + 18, ry + 1, top + 92], 'metal_beam', { col: false, color: 0.45 });
    } else if (k < 0.72) {
      KB.box([rx - 30, ry - 24, top], [rx + 30, ry + 24, top + 70], mat, { col: false, color: tone * 0.97 });
    }
    nBlocks++;
  }

  // ---- hills: full ring. A high ridge behind the citadel (north), terraced slopes east and
  // west, the open wadi valley to the south. The near slopes are sampled finely so the
  // terrace risers read; limestone strata band the faces; colour fades toward the haze with
  // distance. terrainZ() evaluates the exact mesh, so everything placed on the hills is
  // sunk into it rather than floating.
  // ---- ground: the plain the town stands on, out to the foot of the hills. Without it the
  // fringe blocks of the far town stood over nothing and read as floating.
  const GROUND = -160;
  // hills use a non-parallax ground material: POM on a 1400u tile sinks the apparent surface
  // by tens of units, which made everything standing on the slopes look like it floated
  const HILL = 'sand_blend#hill';
  {
    const n = 64, ring = [];
    for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; ring.push([cx + 6620 * Math.cos(a), cy + 6620 * Math.sin(a), GROUND - 0.5]); }
    for (let i = 0; i < n; i++) {
      const A = ring[i], B = ring[(i + 1) % n];
      K.poly('sand_floor', orient([[cx, cy, GROUND - 0.5], A, B], [0, 0, 1]), { uv: (p) => [p[0] / 900, p[1] / 900], col: [0.9, 0.86, 0.8] });
    }
  }
  const RAD = [6600, 6850, 7100, 7350, 7600, 7850, 8100, 8400, 8700, 9500, 10400, 11300];
  const N = 160;
  const ridge = (a) => {
    const north = Math.max(0, Math.sin(a)), south = Math.max(0, -Math.sin(a));
    const n = 0.55 + 0.25 * Math.sin(a * 7 + 1.3) + 0.12 * Math.sin(a * 17 + 0.4) + 0.08 * Math.sin(a * 31 + 2.2);
    return (0.55 + 0.95 * north - 0.5 * south) * n;
  };
  // base height profile by radius (0 at the inner ring -> ridge -> falling away behind)
  const prof = (R) => {
    const t = (R - 6600) / (10400 - 6600);
    return t <= 1 ? Math.sin(Math.min(1, t) * Math.PI / 2) ** 1.3 * 1050 : 1050 - (R - 10400) * 0.28;
  };
  const zAt = (a, R) => {
    if (R <= RAD[0]) return GROUND;
    let z = GROUND + (prof(R) - GROUND) * ridge(a);
    if (R <= 8700 && z > -120) { const st = 56, f = (z % st + st) % st; z = z - f + st * Math.max(0, f / st - 0.72) / 0.28; }
    return z;
  };
  const Z = []; for (let i = 0; i <= N; i++) { Z.push(RAD.map((R) => zAt(Math.PI * 2 * (i % N) / N, R))); }
  const P = (i, k) => { const a = Math.PI * 2 * i / N; return [cx + RAD[k] * Math.cos(a), cy + RAD[k] * Math.sin(a), Z[i][k]]; };
  /** Exact height of the hill mesh at (x, y) (same triangulation as emitted). */
  const terrainZ = (x, y) => {
    const a = (Math.atan2(y - cy, x - cx) + Math.PI * 2) % (Math.PI * 2), R = Math.hypot(x - cx, y - cy);
    if (R <= RAD[0]) return GROUND;
    let k = 0; while (k < RAD.length - 2 && R > RAD[k + 1]) k++;
    const i = Math.floor(a / (Math.PI * 2) * N), f = a / (Math.PI * 2) * N - i, g = Math.min(1, (R - RAD[k]) / (RAD[k + 1] - RAD[k]));
    const z00 = Z[i][k], z10 = Z[i + 1][k], z01 = Z[i][k + 1], z11 = Z[i + 1][k + 1];
    // triangles (A,B,C) and (A,C,D): A=(i,k) B=(i+1,k) C=(i+1,k+1) D=(i,k+1)
    return f >= g ? z00 + (z10 - z00) * f + (z11 - z10) * g : z00 + (z11 - z01) * f + (z01 - z00) * g;
  };
  const uv = (p) => [p[0] / 500, p[1] / 500];
  const HAZE = [0.9, 0.86, 0.8];
  const tint = (p, k) => {
    const strata = 0.9 + 0.1 * Math.sin(p[2] / 23) * Math.sin(p[2] / 61 + 1);
    const green = k <= 8 ? 0.1 : 0;
    const base = [0.86 * strata - green * 0.5, 0.8 * strata, 0.68 * strata - green * 0.4];
    const f = Math.min(1, 0.22 + (RAD[Math.min(k | 0, RAD.length - 1)] - 6600) / 4700 * 0.6);
    return base.map((v, j) => v + (HAZE[j] - v) * f);
  };
  for (let i = 0; i < N; i++) {
    for (let k = 0; k < RAD.length - 1; k++) {
      const A = P(i, k), B = P(i + 1, k), C = P(i + 1, k + 1), D = P(i, k + 1);
      const col = (p) => tint(p, k);
      K.poly(HILL, orient([A, B, C], [0, 0, 1]), { uv, col });
      K.poly(HILL, orient([A, C, D], [0, 0, 1]), { uv, col });
    }
  }
  /** Box standing on the hills: base sunk 50u below the lowest terrain point under it. */
  const onHill = (x0, y0, x1, y1, h, mat, color) => {
    const zs = [terrainZ(x0, y0), terrainZ(x1, y0), terrainZ(x1, y1), terrainZ(x0, y1), terrainZ((x0 + x1) / 2, (y0 + y1) / 2)];
    const lo = Math.min(...zs), hi = Math.max(...zs);
    K.box([x0, y0, lo - 80], [x1, y1, hi + h], mat + '#far', { col: false, color });
  };
  // (the old scatter of tiny grove props read as pale specks: its draws are kept so the hilltop
  // village below stays where it was, and readable groves are built further down)
  for (let t = 0; t < 46; t++) { const a = r() * Math.PI * 2; if (Math.sin(a) < -0.4) continue; r(); r(); }
  let nGrove = 0;
  const rh = rng(0x7e44);
  const FAR = (m) => m + '#far';                       // far field: no shadow casting
  // ---- terrace retaining walls: one along every 150u contour of the terraced belt, facing
  // downhill (toward the town), dry-stone grey against the sand so the steps read from afar
  const RISE = 150, NA = 360;
  const contourR = (a, zc) => {
    const ca = Math.cos(a), sa = Math.sin(a);
    let lo = RAD[0] + 1, hi = 8700;
    if (terrainZ(cx + hi * ca, cy + hi * sa) < zc || terrainZ(cx + lo * ca, cy + lo * sa) >= zc) return null;
    for (let it = 0; it < 22; it++) { const m = (lo + hi) / 2; if (terrainZ(cx + m * ca, cy + m * sa) < zc) lo = m; else hi = m; }
    return (lo + hi) / 2;
  };
  let nTerr = 0;
  const terraces = [];                                  // [a, R, zc] samples, for the groves
  for (let zc = GROUND + RISE; zc < 900; zc += RISE) {
    let prev = null;
    for (let i = 0; i <= NA; i++) {
      const a = (i % NA) / NA * Math.PI * 2;
      const R = Math.sin(a) < -0.45 ? null : contourR(a, zc);
      if (R == null) { prev = null; continue; }
      const p = [cx + R * Math.cos(a), cy + R * Math.sin(a)];
      if (i % 3 === 0) terraces.push([a, R, zc]);
      if (prev) {
        // wall: face toward the centre, 70u tall, sunk 40u; a capstone strip on top
        const h = 62 + 14 * Math.sin(a * 23 + zc), q0 = prev, q1 = p;
        const inw = (q) => { const dx = cx - q[0], dy = cy - q[1], l = Math.hypot(dx, dy); return [q[0] - dx / l * 30, q[1] - dy / l * 30]; };
        const n0 = [cx - (q0[0] + q1[0]) / 2, cy - (q0[1] + q1[1]) / 2, 0];
        const tone = 0.9 + 0.08 * Math.sin(i * 1.7 + zc);
        K.poly(FAR('stone_block'), orient([[q0[0], q0[1], zc - 40], [q1[0], q1[1], zc - 40], [q1[0], q1[1], zc + h], [q0[0], q0[1], zc + h]], n0), { col: [tone, tone * 0.96, tone * 0.9] });
        const a0 = inw(q0), a1 = inw(q1);
        K.poly(FAR('stone_block'), orient([[q0[0], q0[1], zc + h], [q1[0], q1[1], zc + h], [a1[0], a1[1], zc + h - 6], [a0[0], a0[1], zc + h - 6]], [0, 0, 1]), { col: [1.0, 0.97, 0.9] });
        nTerr++;
      }
      prev = p;
    }
  }
  // ---- olive groves: rows of dark round canopies on the terrace treads, 30-60 trees each
  const canopy = (x, y, z, rad, ht, k) => {
    const n = 6, mid = z + ht * 0.45, top = z + ht, g = [0.2 * k, 0.26 * k, 0.15 * k], gl = [0.27 * k, 0.33 * k, 0.19 * k];
    const ring = [], low = [];
    for (let j = 0; j < n; j++) { const t = (j + 0.5 * (k > 0.9)) / n * Math.PI * 2; ring.push([x + rad * Math.cos(t), y + rad * Math.sin(t), mid]); low.push([x + rad * 0.55 * Math.cos(t), y + rad * 0.55 * Math.sin(t), z]); }
    for (let j = 0; j < n; j++) {
      const A = ring[j], B = ring[(j + 1) % n], C = low[(j + 1) % n], D = low[j];
      const nn = [(A[0] + B[0]) / 2 - x, (A[1] + B[1]) / 2 - y, 0.4 * rad];
      K.poly(FAR('plaster_white'), orient([A, B, [x, y, top]], [nn[0], nn[1], rad]), { col: gl });
      K.poly(FAR('plaster_white'), orient([D, C, B, A], [nn[0], nn[1], -0.2 * rad]), { col: g });
    }
  };
  const grove = (a0, a1, R0, rows, per) => {
    // trees in rows following the terraces between angles a0..a1, from radius R0 outward
    let n = 0;
    for (let j = 0; j < rows; j++) {
      const Rr = R0 + j * 150 + rh() * 30;
      for (let i = 0; i < per; i++) {
        if (rh() < 0.1) continue;
        const a = a0 + (a1 - a0) * (i + 0.5 + (rh() - 0.5) * 0.3) / per;
        const x = cx + Rr * Math.cos(a), y = cy + Rr * Math.sin(a);
        const s = 0.8 + rh() * 0.45;
        canopy(x, y, terrainZ(x, y) - 6, 62 * s, 120 * s, 0.8 + rh() * 0.35);
        n++;
      }
    }
    nGrove++;
    return n;
  };
  let nTrees = 0;
  // the NE / E slopes framed by the hills view, plus the W and N slopes for the overview
  for (const [a0, a1, R0, rows, per] of [[0.08, 0.2, 6900, 4, 11], [0.36, 0.5, 7300, 5, 10], [0.7, 0.82, 6800, 4, 12], [1.02, 1.12, 7600, 3, 12], [-0.22, -0.1, 7000, 4, 10],
    [2.4, 2.55, 7000, 4, 11], [2.95, 3.1, 7200, 4, 10], [1.75, 1.9, 7000, 3, 12]]) nTrees += grove(a0, a1, R0, rows, per);
  // ---- hamlets: tight clusters of flat-roofed houses on the terraces, with a tower or dome
  const hamlet = (a, R, nb) => {
    const hx = cx + R * Math.cos(a), hy = cy + R * Math.sin(a);
    const tx = -Math.sin(a), ty = Math.cos(a), ox = -Math.cos(a), oy = -Math.sin(a);   // along slope / toward centre
    for (let j = 0; j < nb; j++) {
      const u = (j % 4 - 1.5) * 150 + (rh() - 0.5) * 40, v = Math.floor(j / 4) * -150 + (rh() - 0.5) * 30;
      const px = hx + tx * u - ox * v, py = hy + ty * u - oy * v;
      const sz = 90 + rh() * 60, H = 110 + rh() * 110;
      onHill(px - sz / 2, py - sz / 2, px + sz / 2, py + sz / 2, H, rh() < 0.75 ? 'plaster_white' : 'adobe', 0.86 + rh() * 0.1);
      // windows on the face toward the town
      const zt = terrainZ(px, py);
      const fx = Math.abs(ox) > Math.abs(oy), sg = fx ? Math.sign(ox) : Math.sign(oy);
      for (let w = -1; w <= 1; w += 2) {
        const wz = zt + 40 + rh() * 30, c = fx ? [px + sg * (sz / 2 + 0.8), py + w * sz * 0.22] : [px + w * sz * 0.22, py + sg * (sz / 2 + 0.8)];
        const P = fx ? [[c[0], c[1] - 10, wz], [c[0], c[1] + 10, wz], [c[0], c[1] + 10, wz + 30], [c[0], c[1] - 10, wz + 30]]
          : [[c[0] - 10, c[1], wz], [c[0] + 10, c[1], wz], [c[0] + 10, c[1], wz + 30], [c[0] - 10, c[1], wz + 30]];
        const nn = fx ? [sg, 0, 0] : [0, sg, 0];
        winPane(K, orient(P, nn), nn);
      }
    }
    if (rh() < 0.5) onHill(hx - 30, hy - 30, hx + 30, hy + 30, 330, 'stone_block', 0.84);
    else { const z = terrainZ(hx, hy) + 150; onHill(hx - 55, hy - 55, hx + 55, hy + 55, 150, 'plaster_white', 0.92); dome(K, hx, hy, z, 50, 'plaster_white'); }
  };
  hamlet(0.28, 7700, 10);
  hamlet(0.62, 8150, 8);
  hamlet(2.75, 7600, 9);
  // (isolated hamlet boxes on the open slopes were removed: with no context they read as
  // floating cubes from the overview; the hilltop village carries the far silhouette)
  // a hilltop village on the northern ridge: walls, stacked houses, a tower (pure silhouette)
  {
    let best = Math.PI / 2, bz = -Infinity;
    for (let a = Math.PI * 0.3; a < Math.PI * 0.7; a += 0.02) { const z = zAt(a, 10400); if (z > bz) { bz = z; best = a; } }
    const vx = cx + 10400 * Math.cos(best), vy = cy + 10400 * Math.sin(best);
    for (let j = 0; j < 34; j++) {
      const ox = (r() - 0.5) * 1100, oy = (r() - 0.5) * 360, d2 = Math.abs(ox) / 550;
      const sz = 80 + r() * 110, H = 120 + r() * 220 * (1.2 - d2);
      onHill(vx + ox - sz / 2, vy + oy - sz / 2, vx + ox + sz / 2, vy + oy + sz / 2, H, r() < 0.7 ? 'plaster_white' : 'adobe', 0.82);
    }
    onHill(vx - 50, vy - 50, vx + 50, vy + 50, 520, 'stone_block', 0.82);
  }
  K.skylineGroves = nGrove;
  K.skylineStats0 = { terraceWalls: nTerr, trees: nTrees };
  K.skylineStats = { blocks: nBlocks, dishes: nDish, ...K.skylineStats0, cx: Math.round(cx), cy: Math.round(cy) };
}
