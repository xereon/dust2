// Qasr far layer: a ring of low-poly 2-4 storey town blocks (parapets, balcony slabs, dark
// windows, water tanks, dishes, antennas) beyond the roof fill, and a full ring of hazy hills:
// a high ridge behind the citadel in the north, lower terraced slopes east and west, and the
// open valley of the wadi to the south. Nothing here collides; everything lands in the shared
// per-material buckets, so it adds only a handful of draw calls.
import { rng } from '../../core/mathx.js';

const orient = (P, n) => {
  let nx = 0, ny = 0, nz = 0;
  for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length]; nx += (a[1] - b[1]) * (a[2] + b[2]); ny += (a[2] - b[2]) * (a[0] + b[0]); nz += (a[0] - b[0]) * (a[1] + b[1]); }
  return nx * n[0] + ny * n[1] + nz * n[2] < 0 ? P.slice().reverse() : P;
};
const PAD0 = 500, PAD1 = 2100, CELL = 230;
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
    const tone = 0.86 + 0.1 * r();
    K.box([bx, by, zb], [bx + w, by + d, top], mat, { col: false, color: tone });
    // stepped massing: a set-back upper storey over part of the block
    let top2 = top;
    if (r() < 0.55) {
      const fx0 = bx + w * (r() < 0.5 ? 0 : 0.4), fy0 = by + d * (r() < 0.5 ? 0 : 0.4);
      top2 = top + 90 + Math.round(r()) * 40;
      K.box([fx0, fy0, top], [fx0 + w * 0.6, fy0 + d * 0.6, top2], mat, { col: false, color: tone * 0.97 });
      K.box([fx0 - 3, fy0 - 3, top2], [fx0 + w * 0.6 + 3, fy0 + d * 0.6 + 3, top2 + 6], 'plaster_trim', { col: false, color: 0.93 });
      const sw = w * 0.6, sd = d * 0.6, zw = top + 26;
      for (const [ax, ay, ux, uy, nn, L] of [[fx0, fy0 - 0.6, 1, 0, [0, -1, 0], sw], [fx0, fy0 + sd + 0.6, 1, 0, [0, 1, 0], sw], [fx0 - 0.6, fy0, 0, 1, [-1, 0, 0], sd], [fx0 + sw + 0.6, fy0, 0, 1, [1, 0, 0], sd]]) {
        const nw = Math.max(1, Math.floor(L / 60));
        for (let k = 0; k < nw; k++) {
          const m = (k + 0.5) * L / nw;
          const Q = [[ax + ux * (m - 11), ay + uy * (m - 11), zw], [ax + ux * (m + 11), ay + uy * (m + 11), zw], [ax + ux * (m + 11), ay + uy * (m + 11), zw + 40], [ax + ux * (m - 11), ay + uy * (m - 11), zw + 40]];
          K.poly('window_frame', orient(Q, nn), { col: 0.1, normal: nn });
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
        K.poly('window_frame', orient(P, n), { col: 0.1, normal: n });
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
    if (kk < 0.05) dome(K, bx + w / 2, by + d / 2, top, 60 + r() * 30, r() < 0.5 ? 'plaster_white' : 'zellige');
    else if (kk < 0.08) {
      const tw = 56, th = 160 + r() * 200, tx = bx + w * 0.3, ty = by + d * 0.3;
      K.box([tx, ty, top], [tx + tw, ty + tw, top + th], 'stone_block', { col: false, color: 0.9 });
      for (const [px, py] of [[0, 0], [tw - 10, 0], [tw - 10, tw - 10], [0, tw - 10]]) K.box([tx + px, ty + py, top + th], [tx + px + 10, ty + py + 10, top + th + 40], 'stone_block', { col: false, color: 0.9 });
      K.box([tx - 4, ty - 4, top + th + 40], [tx + tw + 4, ty + tw + 4, top + th + 50], 'stone_block', { col: false, color: 0.88 });
    } else if (kk < 0.16) {
      K.prop('clothLine', [w * 0.6, 'laundry', 8, (bx * 3 + by) | 0], [bx + w / 2, by + d / 2, top + 60], r() * 180);
      for (const s2 of [-1, 1]) K.box([bx + w / 2 + s2 * w * 0.3 - 1.5, by + d / 2 - 1.5, top], [bx + w / 2 + s2 * w * 0.3 + 1.5, by + d / 2 + 1.5, top + 64], 'metal_beam', { col: false, color: 0.45 });
    }
    // roof clutter
    const k = r();
    const rx = bx + w * (0.25 + 0.5 * r()), ry = by + d * (0.25 + 0.5 * r());
    if (k < 0.18 && nDish < 18) { K.prop('satelliteDish', [{ roof: true }], [rx, ry, top], Math.atan2(cy - ry, cx - rx) * 180 / Math.PI + 90); nDish++; }
    else if (k < 0.45) {
      const oct = []; for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; oct.push([rx + 18 * Math.cos(a), ry + 18 * Math.sin(a)]); }
      K.prismSolid(oct, top + 14, top + 46, r() < 0.5 ? 'plaster_white' : 'metal_barrel', { col: false, color: 0.85 });
      K.box([rx - 16, ry - 16, top], [rx + 16, ry + 16, top + 14], 'metal_beam', { col: false, color: 0.5 });
    } else if (k < 0.6) {
      K.box([rx - 1.5, ry - 1.5, top], [rx + 1.5, ry + 1.5, top + 120], 'metal_beam', { col: false, color: 0.45 });
      K.box([rx - 18, ry - 1, top + 90], [rx + 18, ry + 1, top + 92], 'metal_beam', { col: false, color: 0.45 });
    } else if (k < 0.72) {
      K.box([rx - 30, ry - 24, top], [rx + 30, ry + 24, top + 70], mat, { col: false, color: tone * 0.97 });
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
  const uv = (p) => [p[0] / 1400, p[1] / 1400];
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
    K.box([x0, y0, lo - 80], [x1, y1, hi + h], mat, { col: false, color });
  };
  // olive groves on the terraces (east, west and north slopes)
  let nGrove = 0;
  for (let t = 0; t < 46; t++) {
    const a = r() * Math.PI * 2;
    if (Math.sin(a) < -0.4) continue;
    const R0 = 6900 + r() * 1600, gx = cx + R0 * Math.cos(a), gy = cy + R0 * Math.sin(a);
    K.prop('grove', [380 + r() * 260, 150, 24, t], [gx, gy, terrainZ(gx, gy) - 10], (a * 180 / Math.PI) + 90);
    nGrove++;
  }
  // hamlets on the slopes
  for (let t = 0; t < 22; t++) {
    const a = r() * Math.PI * 2;
    if (Math.sin(a) < -0.5) continue;
    const R0 = 7600 + r() * 1400;
    const px = cx + R0 * Math.cos(a), py = cy + R0 * Math.sin(a);
    const n = 1 + Math.floor(r() * 4);
    for (let j = 0; j < n; j++) {
      const sz = 90 + r() * 90, H = 90 + r() * 140, ox = (r() - 0.5) * 300, oy = (r() - 0.5) * 300;
      onHill(px + ox - sz / 2, py + oy - sz / 2, px + ox + sz / 2, py + oy + sz / 2, H, 'plaster_white', 0.8);
    }
  }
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
  K.skylineStats = { blocks: nBlocks, dishes: nDish };
}
