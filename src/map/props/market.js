// Market, garden and rooftop props for Qasr: stalls, sacks, baskets, rugs, dyed cloth and
// laundry lines, shop signs, a handcart, water tanks, lanterns, antennas, and the vegetation
// (shade tree, olive, bougainvillea). Same conventions as the rest of props/ (see props.js):
// local Three axes, Source units, base at y = 0; wall props face +z out of the wall.
import * as THREE from 'three';
import { PropBuilder, cbox, rod, lathe, disc, sweep, paint, lerp, smooth, uvXform, boxUV } from './core.js';
import { vn, signUV } from './tex.js';

const WOOD = 'wood:door', TAN = 'wood:tan';

// ---- shared bits ----------------------------------------------------------------------------------
/** Box with uvs in inches/64 (wood atlases expect ~1/128 along the grain; good enough for small parts). */
function plank(pb, key, min, max, tint = [1, 1, 1], s = 1 / 64) {
  const g = boxUV(cbox(min, max, 0.25), s);
  pb.add(key, g, null, tint);
}
/** Three crossed alpha cards around c (a leaf cluster), normals bent away from `from` (canopy centre). */
function cluster(c, size, r, from, squash = 0.8) {
  const pos = [], nrm = [], uv = [], idx = [];
  const yaw0 = r.f(0, Math.PI);
  const planes = [[yaw0, 0], [yaw0 + Math.PI / 2, 0], [r.f(0, Math.PI), Math.PI / 2]];
  const out = new THREE.Vector3().subVectors(c, from); out.y = Math.max(out.y, 0) + size * 0.6; out.normalize();
  const u0 = r.f(0, 1) < 0.5 ? 0 : 1;
  for (const [yaw, tilt] of planes) {
    const ax = new THREE.Vector3(Math.cos(yaw), 0, Math.sin(yaw));
    const ay = tilt ? new THREE.Vector3(-Math.sin(yaw), 0, Math.cos(yaw)) : new THREE.Vector3(0, squash, 0);
    const base = pos.length / 3;
    for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const p = c.clone().addScaledVector(ax, sx * size / 2).addScaledVector(ay, sy * size / 2);
      pos.push(p.x, p.y, p.z);
      // bent normal: mostly the canopy's outward direction, a little of the corner direction
      const n = out.clone().multiplyScalar(0.8).add(new THREE.Vector3(sx * 0.2, sy * 0.15 + 0.15, 0)).normalize();
      nrm.push(n.x, n.y, n.z);
      uv.push(u0 ? (1 - (sx + 1) / 2) : (sx + 1) / 2, (sy + 1) / 2);
    }
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}
/** Tapered, bent limb from a to b (radius r0 -> r1) with a little wander. */
function limb(pb, key, a, b, r0, r1, rr, tint, segs = 6) {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b);
  const L = A.distanceTo(B);
  const m1 = A.clone().lerp(B, 0.33).add(new THREE.Vector3(rr.f(-1, 1), rr.f(-0.4, 0.4), rr.f(-1, 1)).multiplyScalar(L * 0.12));
  const m2 = A.clone().lerp(B, 0.66).add(new THREE.Vector3(rr.f(-1, 1), rr.f(-0.4, 0.4), rr.f(-1, 1)).multiplyScalar(L * 0.1));
  const g = sweep(new THREE.CatmullRomCurve3([A, m1, m2, B]), segs, 7, (t) => lerp(r0, r1, t));
  uvXform(g, 1 / 48, 1 / 24);
  pb.add(key, g, null, tint);
  return B;
}

// ---- vegetation -----------------------------------------------------------------------------------
/** shadeTree(h = 330, spread = 210): broad old ficus-like tree with a split trunk and a dense
 *  dappling canopy (alpha leaf cards). Collider = trunk only. */
export function shadeTree(h = 330, spread = 210, seed = 1) {
  const pb = new PropBuilder('shadeTree', `${h}:${spread}:${seed}`), r = pb.rand;
  const bark = [0.46, 0.42, 0.37];
  // buttressed trunk splitting into 3-4 leaders
  const fork = [r.f(-6, 6), h * 0.36, r.f(-6, 6)];
  limb(pb, 'stone:white', [0, -4, 0], fork, 17, 12, r, bark, 8);
  for (let k = 0; k < 4; k++) {
    const a = k * 1.7 + r.f(-0.3, 0.3);
    limb(pb, 'stone:white', [Math.cos(a) * 9, 0, Math.sin(a) * 9], [Math.cos(a) * 24, -3, Math.sin(a) * 24], 6, 3, r, bark, 3);
  }
  const from = new THREE.Vector3(0, h * 0.68, 0);
  const tips = [];
  const leaders = 4;
  for (let k = 0; k < leaders; k++) {
    const a = (k / leaders) * Math.PI * 2 + r.f(-0.4, 0.4);
    const e = [fork[0] + Math.cos(a) * spread * 0.42, h * r.f(0.62, 0.74), fork[2] + Math.sin(a) * spread * 0.42];
    limb(pb, 'stone:white', fork, e, 10, 5, r, bark, 6);
    for (let j = 0; j < 3; j++) {
      const b2 = a + r.f(-0.9, 0.9);
      const e2 = [e[0] + Math.cos(b2) * spread * r.f(0.2, 0.4), e[1] + r.f(10, 50), e[2] + Math.sin(b2) * spread * r.f(0.2, 0.4)];
      limb(pb, 'stone:white', e, e2, 4.5, 1.6, r, bark, 4);
      tips.push(e2);
    }
  }
  // canopy: an oblate dome of leaf clusters, denser at the rim, open-ish underneath
  // canopy: lobes of smaller clusters (gaps between lobes let sun flecks through)
  const lobes = [];
  for (let k = 0; k < 9; k++) {
    const a = (k / 9) * Math.PI * 2 + r.f(-0.3, 0.3), rr = spread * r.f(0.15, 0.48);
    lobes.push(new THREE.Vector3(Math.cos(a) * rr, h * r.f(0.74, 0.92), Math.sin(a) * rr));
  }
  lobes.push(new THREE.Vector3(0, h * 0.98, 0));
  // second-order branches from the nearest tip into every lobe, then twigs fanning inside it
  for (const L of lobes) {
    let best = tips[0], bd = Infinity;
    for (const t of tips) { const d = L.distanceToSquared(new THREE.Vector3(...t)); if (d < bd) { bd = d; best = t; } }
    const end = limb(pb, 'stone:white', best, L.toArray(), 2.4, 1.1, r, bark, 4);
    for (let k = 0; k < 4; k++) limb(pb, 'stone:white', end.toArray(), L.clone().add(new THREE.Vector3(r.f(-1, 1), r.f(-0.3, 0.6), r.f(-1, 1)).multiplyScalar(spread * 0.16)).toArray(), 1, 0.4, r, bark, 3);
  }
  for (const L of lobes) {
    const n = 24;
    for (let i = 0; i < n; i++) {
      const d = new THREE.Vector3(r.f(-1, 1), r.f(-0.45, 0.6), r.f(-1, 1));
      const c = L.clone().addScaledVector(d, spread * 0.17);
      pb.add('leaf:broad', cluster(c, r.f(34, 52), r, from, 0.75), null, [r.f(0.82, 1.05), r.f(0.88, 1.06), r.f(0.82, 1)]);
    }
  }
  for (const t of tips) pb.add('leaf:broad', cluster(new THREE.Vector3(...t), r.f(50, 64), r, from), null, [0.9, 0.95, 0.9]);
  // exposed roots ring
  pb.weather((x, y) => lerp(0.75, 1, smooth(0, 30, y)), ['leaf:broad']);
  const ring = []; for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2; ring.push([Math.cos(a) * 17, Math.sin(a) * 17]); }
  pb.prism(ring, 0, h * 0.4, 'wood');
  return pb.finish();
}

/** oliveTree(h = 190): gnarled, twisted trunk and a loose silver-green crown. */
export function oliveTree(h = 190, seed = 1) {
  const pb = new PropBuilder('oliveTree', `${h}:${seed}`), r = pb.rand;
  const bark = [0.42, 0.4, 0.36];
  const top = [r.f(-10, 10), h * 0.42, r.f(-10, 10)];
  // two intertwined trunk strands
  for (const s of [-1, 1]) limb(pb, 'stone:white', [s * 6, -3, 0], [top[0] + s * 4, top[1], top[2]], 9, 6, r, bark, 8);
  const from = new THREE.Vector3(0, h * 0.7, 0);
  for (let k = 0; k < 5; k++) {
    const a = (k / 5) * Math.PI * 2 + r.f(-0.4, 0.4);
    const e = [top[0] + Math.cos(a) * h * 0.32, h * r.f(0.6, 0.78), top[2] + Math.sin(a) * h * 0.32];
    limb(pb, 'stone:white', top, e, 5, 2, r, bark, 5);
    for (let j = 0; j < 6; j++) {
      const c = new THREE.Vector3(e[0] + r.f(-30, 30), e[1] + r.f(-10, 40), e[2] + r.f(-30, 30));
      if (j % 2 === 0) limb(pb, 'stone:white', e, c.toArray(), 1.4, 0.5, r, bark, 3);
      pb.add('leaf:olive', cluster(c, r.f(36, 52), r, from, 0.7), null, [r.f(0.9, 1.1), r.f(0.95, 1.08), r.f(0.95, 1.1)]);
    }
  }
  const ring = []; for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; ring.push([Math.cos(a) * 11, Math.sin(a) * 11]); }
  pb.prism(ring, 0, h * 0.4, 'wood');
  return pb.finish();
}

/** bougainvillea(w = 110, h = 150): climber spreading over a wall face (origin on the wall at the
 *  foot, grows up +y and spreads along x, sits just proud of the wall on +z). */
export function bougainvillea(w = 110, h = 150, seed = 1) {
  const pb = new PropBuilder('bougainvillea', `${w}:${h}:${seed}`), r = pb.rand;
  const from = new THREE.Vector3(0, h * 0.5, -40);
  // woody stems fanning up the wall
  for (let k = 0; k < 5; k++) {
    const x1 = r.f(-w / 2, w / 2), y1 = h * r.f(0.55, 1);
    limb(pb, 'stone:white', [r.f(-4, 4), 0, 3], [x1, y1, 4], 1.8, 0.7, r, [0.45, 0.38, 0.3], 5);
  }
  // vines trained sideways along the wall (on old nails), flowering along their length
  for (let k = 0; k < 3; k++) {
    const y0 = h * r.f(0.35, 0.95), dir = r.f(0, 1) < 0.5 ? -1 : 1, len = w * r.f(0.5, 0.9);
    const pts = [];
    for (let i = 0; i <= 6; i++) { const t = i / 6; pts.push(new THREE.Vector3(dir * len * t, y0 + Math.sin(t * 5 + k) * 8 - t * 10, 2.5)); }
    const g = sweep(new THREE.CatmullRomCurve3(pts), 18, 4, (t) => lerp(1.4, 0.5, t));
    uvXform(g, 1 / 48, 1 / 24); pb.add('stone:white', g, null, [0.45, 0.38, 0.3]);
    for (let i = 1; i <= 6; i++) pb.add('leaf:bloom', cluster(pts[i].clone().add(new THREE.Vector3(r.f(-6, 6), r.f(-6, 6), r.f(3, 9))), r.f(16, 26), r, from, 0.9), null, [1, 1, 1]);
  }
  // sparse, irregular clusters: denser along the stems' fan, thinning to a ragged edge
  const N = Math.round(w * h / 520);
  for (let i = 0; i < N; i++) {
    const t = Math.pow(r.f(0.1, 1), 0.8);
    const spread = w / 2 * (0.35 + 0.65 * t);
    const x = r.f(-1, 1) * spread * (r.f(0, 1) < 0.25 ? 1.15 : 0.85);
    const y = h * t + r.f(-12, 12);
    const c = new THREE.Vector3(x, y, r.f(4, 16));
    pb.add('leaf:bloom', cluster(c, r.f(18, 32), r, from, 0.9), null, [r.f(0.85, 1.05), r.f(0.9, 1.1), r.f(0.85, 1.05)]);
  }
  // a few sprays spilling over the top and drooping tendrils
  for (let i = 0; i < N / 6; i++) pb.add('leaf:bloom', cluster(new THREE.Vector3(r.f(-w / 2, w / 2) * 0.8, h + r.f(-6, 18), r.f(4, 18)), r.f(18, 28), r, from), null, [1, 1, 1]);
  return pb.finish();
}

// ---- market ---------------------------------------------------------------------------------------
const GOODS = ['spice', 'pottery', 'cloth', 'produce'];
const SPICE_COL = [[0.82, 0.46, 0.12], [0.62, 0.18, 0.1], [0.86, 0.72, 0.2], [0.42, 0.3, 0.18], [0.5, 0.52, 0.22], [0.75, 0.62, 0.42]];
/** Heap of loose goods (cone) in a shallow bowl. */
function heap(pb, x, y, z, R, col, r) {
  const bowl = lathe([[R * 0.7, 0, true], [R, R * 0.35], [R * 1.05, R * 0.45, true], [R * 0.95, R * 0.4]], 12);
  bowl.translate(x, y, z); pb.add('stone:clay', bowl, null, [0.95, 0.85, 0.75]);
  const cone = new THREE.ConeGeometry(R * 0.95, R * r.f(0.8, 1.2), 12, 2);
  cone.translate(x, y + R * 0.4 + R * 0.45, z);
  pb.add('plain:0.95', cone, null, col);
}
/** stall(w = 96, d = 56, color = 'madder', goods = 0|'spice'|'pottery'|'cloth'|'produce'):
 *  market stall, customer side +z. Timber posts, plank counter on trestles, a striped canvas
 *  canopy pitched toward the front, goods on the counter. Collider: the counter. */
export function stall(w = 96, d = 56, color = 'madder', goods = 0) {
  const pb = new PropBuilder('stall', `${w}:${d}:${color}:${goods}`), r = pb.rand;
  const kind = typeof goods === 'number' ? GOODS[goods % 4] : goods;
  const hb = 104, hf = 90, ct = 34;
  const ptint = [0.82, 0.78, 0.72];
  for (const [x, z, hh] of [[-w / 2 + 3, -d / 2 + 3, hb], [w / 2 - 3, -d / 2 + 3, hb], [-w / 2 + 3, d / 2 - 3, hf], [w / 2 - 3, d / 2 - 3, hf]]) {
    plank(pb, WOOD, [x - 2, 0, z - 2], [x + 2, hh, z + 2], ptint);
  }
  // rails
  plank(pb, WOOD, [-w / 2, hb - 4, -d / 2 + 1], [w / 2, hb, -d / 2 + 5], ptint);
  plank(pb, WOOD, [-w / 2, hf - 4, d / 2 - 5], [w / 2, hf, d / 2 - 1], ptint);
  // counter (front two thirds) on trestles + an apron board
  const cz0 = -d * 0.1, cz1 = d / 2;
  plank(pb, TAN, [-w / 2 + 2, ct - 3, cz0], [w / 2 - 2, ct, cz1], [0.95, 0.9, 0.82]);
  plank(pb, TAN, [-w / 2 + 2, 6, cz1 - 2], [w / 2 - 2, ct - 3, cz1], [0.85, 0.8, 0.72]);
  for (const x of [-w / 2 + 10, w / 2 - 10]) plank(pb, WOOD, [x - 1.5, 0, cz0 + 2], [x + 1.5, ct - 3, cz1 - 3], ptint);
  // canopy: striped canvas sagging between the rails, pitched down to the front, short valance
  const nx = 16, nz = 8, pos = [], uv = [], idx = [];
  for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
    const u = i / nx, v = j / nz;
    const x = -w / 2 - 4 + (w + 8) * u, z = -d / 2 - 2 + (d + 10) * v;
    const y = lerp(hb + 2, hf - 2, v) - 3 * Math.sin(u * Math.PI) * Math.sin(v * Math.PI) + 0.6 * Math.sin(u * 19);
    pos.push(x, y, z); uv.push(x / 64, z / 64);
  }
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const a = j * (nx + 1) + i; idx.push(a, a + nx + 1, a + 1, a + 1, a + nx + 1, a + nx + 2); }
  // valance
  const base = pos.length / 3;
  for (let k = 0; k <= 1; k++) for (let i = 0; i <= nx; i++) {
    const u = i / nx, x = -w / 2 - 4 + (w + 8) * u;
    pos.push(x, hf - 2 - k * 9 + (k ? 1.6 * Math.sin(u * nx * Math.PI) : 0), d / 2 + 8); uv.push(x / 64, k * 0.15);
  }
  for (let i = 0; i < nx; i++) { const a = base + i; idx.push(a, a + nx + 1, a + 1, a + 1, a + nx + 1, a + nx + 2); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  pb.add(`awning:${color}`, g);
  // goods
  if (kind === 'spice') {
    const n = Math.max(3, Math.floor(w / 22));
    for (let i = 0; i < n; i++) for (const zz of [cz0 + 10, cz1 - 10]) heap(pb, -w / 2 + 12 + i * (w - 24) / (n - 1), ct, zz, r.f(6, 8), r.pick(SPICE_COL), r);
  } else if (kind === 'pottery') {
    for (let i = 0; i < Math.floor(w / 14); i++) {
      const R = r.f(4, 7), H = r.f(8, 16);
      const jar = lathe([[0.01, 0, true], [R * 0.7, 0.2], [R, H * 0.45], [R * 0.6, H * 0.85], [R * 0.45, H], [R * 0.55, H * 1.05, true], [0.01, H * 1.02]], 10);
      jar.translate(-w / 2 + 8 + i * 14 + r.f(-2, 2), ct, r.f(cz0 + 8, cz1 - 8));
      pb.add('stone:clay', jar, null, r.f(0, 1) < 0.3 ? [0.55, 0.65, 0.7] : [1, r.f(0.85, 1), r.f(0.8, 0.95)]);
    }
  } else if (kind === 'cloth') {
    const cols = [[0.62, 0.16, 0.13], [0.17, 0.22, 0.42], [0.86, 0.58, 0.14], [0.88, 0.84, 0.74], [0.27, 0.5, 0.42]];
    for (let i = 0; i < Math.floor(w / 13); i++) {
      const b = new THREE.CylinderGeometry(5, 5, d * 0.5, 10); b.rotateX(Math.PI / 2);
      b.translate(-w / 2 + 9 + i * 12.5, ct + 5 + (i % 2) * 3, (cz0 + cz1) / 2);
      pb.add('canvas:ivory', b, null, r.pick(cols).map((c) => c / 0.88));
    }
  } else {
    for (let i = 0; i < Math.floor(w / 26); i++) {
      const cx = -w / 2 + 14 + i * 26;
      plank(pb, TAN, [cx - 11, ct, cz0 + 6], [cx + 11, ct + 7, cz1 - 6], [0.9, 0.85, 0.75]);
      const col = r.pick([[0.85, 0.5, 0.12], [0.75, 0.15, 0.1], [0.5, 0.6, 0.2], [0.9, 0.78, 0.3]]);
      for (let k = 0; k < 9; k++) {
        const s = new THREE.IcosahedronGeometry(r.f(2.6, 3.4), 1);
        s.translate(cx + r.f(-8, 8), ct + 8 + r.f(0, 3), r.f(cz0 + 9, cz1 - 9));
        pb.add('plain:0.6', s, null, col.map((c) => c * r.f(0.85, 1.1)));
      }
    }
  }
  // stock under the counter: a sack and a crate
  sackGeo(pb, -w / 4, -d / 2 + 14, r, 0.9);
  plank(pb, TAN, [w / 8, 0, -d / 2 + 6], [w / 8 + 24, 18, -d / 2 + 24], [0.85, 0.8, 0.7]);
  pb.weather((x, y) => lerp(0.72, 1, smooth(0, 20, y)), [`awning:${color}`]);
  pb.box([-w / 2, 0, cz0], [w / 2, ct, cz1], 'wood');
  return pb.finish();
}

/** Lumpy burlap sack at (x, z) into pb (open sacks get a spice heap). */
function sackGeo(pb, x, z, r, s = 1, open = false, col = null) {
  const R = 9 * s, H = 24 * s;
  const prof = open
    ? [[0.01, 0, true], [R * 0.85, 0.5], [R, H * 0.3], [R * 0.95, H * 0.7], [R * 1.08, H * 0.78, true], [R * 1.02, H * 0.86, true], [R * 0.8, H * 0.8]]
    : [[0.01, 0, true], [R * 0.85, 0.5], [R, H * 0.35], [R * 0.85, H * 0.8], [R * 0.4, H * 0.95], [R * 0.3, H * 1.05, true], [R * 0.4, H * 1.12], [0.01, H * 1.1]];
  const g = lathe(prof, 12);
  const p = g.attributes.position, sd = r.f(0, 50);
  for (let i = 0; i < p.count; i++) {
    const px = p.getX(i), py = p.getY(i), pz = p.getZ(i);
    const k = 1 + (vn(px / 5 + sd, py / 5 + pz / 5) - 0.5) * 0.25;
    p.setXYZ(i, px * k, py, pz * k * 0.85);
  }
  g.computeVertexNormals();
  uvXform(g, 1 / 24, 1 / 24);
  g.rotateY(r.f(0, Math.PI)); g.translate(x, 0, z);
  const t = r.f(0.85, 1.05);
  pb.add('burlap', g, null, [t, t * 0.97, t * 0.92]);
  if (open) {
    const cone = new THREE.ConeGeometry(R * 0.9, R * r.f(0.7, 1.1), 12, 2);
    cone.translate(x, H * 0.8 + R * 0.4, z);
    pb.add('plain:0.95', cone, null, col || r.pick(SPICE_COL));
  }
}
/** sacks(n = 3, open = false): a small group of burlap sacks (open ones show heaped spice). */
export function sacks(n = 3, open = false, seed = 1) {
  const pb = new PropBuilder('sacks', `${n}:${open}:${seed}`), r = pb.rand;
  const spots = [[0, 0], [20, 4], [-18, 6], [4, 19], [-10, -17], [16, -16]];
  for (let i = 0; i < n; i++) sackGeo(pb, spots[i % 6][0] + r.f(-2, 2), spots[i % 6][1] + r.f(-2, 2), r, r.f(0.85, 1.1), open && i % 3 !== 2);
  pb.weather((x, y) => lerp(0.72, 1, smooth(0, 10, y)));
  if (n > 2) pb.box([-26, 0, -14], [26, 22, 26], 'cloth');
  return pb.finish();
}

/** basket(r = 11, h = 10, fill = 'olive'|'bread'|'empty'): coiled basket with a fill. */
export function basket(R = 11, h = 10, fill = 'olive') {
  const pb = new PropBuilder('basket', `${R}:${h}:${fill}`), r = pb.rand;
  const g = lathe([[0.01, 0, true], [R * 0.8, 0.3], [R, h * 0.6], [R * 1.08, h, true], [R * 0.98, h * 1.02, true], [R * 0.9, h * 0.6], [R * 0.7, 1.2], [0.01, 1.2]], 16);
  uvXform(g, 1 / 16, 1 / 6);
  pb.add('rope', g, null, [1.05, 0.95, 0.78]);
  if (fill !== 'empty') {
    const col = fill === 'bread' ? [0.82, 0.62, 0.36] : fill === 'lemon' ? [0.92, 0.82, 0.25] : [0.28, 0.3, 0.14];
    const n = fill === 'bread' ? 5 : 26;
    for (let i = 0; i < n; i++) {
      const s = fill === 'bread' ? new THREE.SphereGeometry(4, 8, 5) : new THREE.IcosahedronGeometry(fill === 'lemon' ? 2.4 : 1.4, fill === 'lemon' ? 1 : 0);
      if (fill === 'bread') s.scale(1.2, 0.5, 1.2);
      const a = r.f(0, Math.PI * 2), rr = Math.sqrt(r.f(0, 1)) * R * 0.78;
      s.translate(Math.cos(a) * rr, h * 0.85 + r.f(0, 2), Math.sin(a) * rr);
      pb.add('plain:0.5', s, null, col.map((c) => c * r.f(0.85, 1.12)));
    }
  }
  return pb.finish();
}

/** rug(w = 56, h = 96, pattern = 0, mode = 'hang'|'floor'|'rail'): kilim. 'hang': wall prop,
 *  top edge at y = 0 hanging down to -h. 'rail': draped over a rail along x at y = 0 (both
 *  halves hang). 'floor': lying flat (walkable). */
export function rug(w = 56, h = 96, pattern = 0, mode = 'hang') {
  const pb = new PropBuilder('rug', `${w}:${h}:${pattern}:${mode}`), r = pb.rand;
  const nx = 10, ny = 18, pos = [], uv = [], idx = [];
  for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
    const u = i / nx, v = j / ny, x = (u - 0.5) * w;
    if (mode === 'floor') pos.push(x, 0.4 + 0.3 * Math.sin(u * 7 + v * 5), (v - 0.5) * h);
    else if (mode === 'rail') {
      const s = v * h - h / 2, side = Math.sign(s) || 1;
      const a = Math.abs(s);
      pos.push(x, -Math.max(0, a - 3) + 0.6 * Math.sin(u * 9 + v * 4), side * Math.min(a, 3) + side * 0.8 * Math.sin(u * 11) * smooth(4, h / 2, a));
    } else pos.push(x, -v * h, 1.2 + 1.4 * Math.sin(u * Math.PI * 3 + 0.7) * smooth(0, 0.3, v) + v * 1.5);
    uv.push(u, 1 - v);
  }
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const a = j * (nx + 1) + i; idx.push(a, a + 1, a + nx + 1, a + 1, a + nx + 2, a + nx + 1); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  pb.add(`rug:${pattern}`, g, null, [1, 1, 1]);
  if (mode === 'hang') pb.add('wood:door', paint(rod([-w / 2 - 4, 0.5, 2], [w / 2 + 4, 0.5, 2], 1.2, 6), [0.6, 0.55, 0.5]));
  return pb.finish();
}

const CLOTH_COLS = ['madder', 'indigo', 'saffron', 'rose', 'mint', 'ivory'];
/** clothLine(len = 160, kind = 'dye'|'laundry', sag = 10): rope along x (ends at ±len/2, y = 0)
 *  with hanging dyed lengths or laundry; strips hang below. */
export function clothLine(len = 160, kind = 'dye', sag = 10, seed = 1) {
  const pb = new PropBuilder('clothLine', `${len}:${kind}:${sag}:${seed}`), r = pb.rand;
  const yAt = (x) => -4 * sag * (0.25 - (x / len) ** 2);
  const pts = []; for (let i = 0; i <= 20; i++) { const x = -len / 2 + (len * i) / 20; pts.push(new THREE.Vector3(x, yAt(x), 0)); }
  const rope = sweep(new THREE.CatmullRomCurve3(pts), 30, 4, 0.4); uvXform(rope, 1 / 16, 1); pb.add('rope', rope);
  let x = -len / 2 + 10;
  while (x < len / 2 - 14) {
    const W = kind === 'dye' ? r.f(18, 30) : r.f(10, 22), H = kind === 'dye' ? r.f(40, 90) : r.f(14, 34);
    const col = kind === 'dye' ? r.pick(CLOTH_COLS.slice(0, 5)) : r.pick(CLOTH_COLS);
    const nx = 4, ny = kind === 'dye' ? 8 : 4, pos = [], uv = [], idx = [];
    const y0 = yAt(x + W / 2), ph = r.f(0, 6);
    for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
      const u = i / nx, v = j / ny;
      pos.push(x + u * W, y0 + 1 - v * H, Math.sin(u * 3 + ph) * 1.2 + Math.sin(v * 4 + ph) * 2 * v);
      uv.push((x + u * W) / 48, v * H / 48);
    }
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const a = j * (nx + 1) + i; idx.push(a, a + nx + 1, a + 1, a + 1, a + nx + 1, a + nx + 2); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx); g.computeVertexNormals();
    pb.add(`canvas:${col}`, g, null, [1, 1, 1]);
    // pegs
    pb.add('plain:0.8', cbox([x + 1, y0 - 2, -0.8], [x + 2.4, y0 + 2, 0.8], 0.2), null, [0.75, 0.62, 0.45]);
    x += W + r.f(3, kind === 'dye' ? 8 : 12);
  }
  return pb.finish();
}

/** shopSign(name, w = 72): painted board on two iron brackets (wall prop, bottom-centre on the wall). */
export function shopSign(name = 0, w = 72) {
  const pb = new PropBuilder('shopSign', `${name}:${w}`);
  const h = w / 2, u = signUV(name);
  const g = new THREE.PlaneGeometry(w, h);
  const uvA = g.attributes.uv;
  for (let i = 0; i < uvA.count; i++) uvA.setXY(i, lerp(u.u0, u.u1, uvA.getX(i)), lerp(u.v0, u.v1, uvA.getY(i)));
  g.translate(0, h / 2, 2.6);
  pb.add('sign', g, null, [1, 1, 1]);
  plank(pb, WOOD, [-w / 2 - 1.5, -1.5, 0.4], [w / 2 + 1.5, h + 1.5, 2.4], [0.55, 0.5, 0.45]);
  for (const x of [-w / 3, w / 3]) pb.add('iron', paint(cbox([x - 0.6, h + 1, 0], [x + 0.6, h + 4, 3], 0.1), [0.3, 0.3, 0.3]));
  return pb.finish();
}

/** handCart(): two-wheeled timber handcart with shafts, loaded or empty. Front (+x) shafts on the ground. */
export function handCart(load = 1) {
  const pb = new PropBuilder('handCart', String(load)), r = pb.rand;
  const L = 78, W = 40, deck = 26, wr = 15;
  const tilt = Math.atan2(deck - 8, L / 2 + 30);
  const body = new PropBuilder('tmp');
  plank(body, TAN, [-L / 2, deck - 3, -W / 2], [L / 2, deck, W / 2], [0.85, 0.78, 0.68]);
  for (const s of [-1, 1]) plank(body, TAN, [-L / 2, deck, s * W / 2 - 2], [L / 2, deck + 12, s * W / 2], [0.8, 0.74, 0.64]);
  plank(body, TAN, [-L / 2, deck, -W / 2], [-L / 2 + 2, deck + 12, W / 2], [0.8, 0.74, 0.64]);
  for (const s of [-1, 1]) plank(body, WOOD, [-L / 2 + 10, deck - 5, s * (W / 2 - 3) - 1.5], [L / 2 + 36, deck - 2, s * (W / 2 - 3) + 1.5], [0.7, 0.65, 0.58]);
  if (load === 1) {
    for (let i = 0; i < 4; i++) sackGeo(body, -L / 4 + (i % 2) * 22, (i < 2 ? -8 : 9), r, 0.8);
    for (const g of body.buckets.get('burlap') || []) g.translate(0, deck, 0);
  }
  if (load === 2) {
    // washed-out wreck: body rolled onto one side, half sunk in silt, one wheel lying apart
    for (const [k, list] of body.buckets) for (const g of list) { g.rotateX(0.55); g.rotateZ(-0.2); g.translate(0, -12, 4); pb.add(k, g); }
    const t = new THREE.TorusGeometry(wr - 1.5, 1.6, 6, 18); t.rotateX(Math.PI / 2 - 0.12); t.translate(L / 2 + 30, 2.5, -30);
    pb.add(WOOD, t, null, [0.5, 0.46, 0.42]);
    for (let k = 0; k < 6; k++) { const a = (k / 6) * Math.PI; pb.add(WOOD, paint(rod([L / 2 + 30 - Math.cos(a) * 13, 2.5, -30 - Math.sin(a) * 13], [L / 2 + 30 + Math.cos(a) * 13, 2.5, -30 + Math.sin(a) * 13], 0.9, 5), [0.5, 0.46, 0.42])); }
    const w2 = new THREE.TorusGeometry(wr - 1.5, 1.6, 6, 18); w2.rotateX(0.5); w2.translate(-L / 2 + 22, wr - 6, -W / 2 - 4);
    pb.add(WOOD, w2, null, [0.5, 0.46, 0.42]);
    pb.weather((x, y) => lerp(0.55, 0.95, smooth(-4, 20, y)));
    pb.box([-L / 2, 0, -W / 2 - 4], [L / 2 + 10, 26, W / 2 + 4], 'wood');
    return pb.finish();
  }
  for (const [k, list] of body.buckets) for (const g of list) { g.rotateZ(tilt); pb.add(k, g); }
  // wheels at the axle (x = -L/2 + 26) touching the ground
  for (const s of [-1, 1]) {
    const t = new THREE.TorusGeometry(wr - 1.5, 1.6, 6, 18); t.translate(-L / 2 + 22, wr, s * (W / 2 + 3));
    pb.add(WOOD, t, null, [0.55, 0.5, 0.45]);
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI;
      pb.add(WOOD, paint(rod([-L / 2 + 22 - Math.cos(a) * (wr - 2), wr - Math.sin(a) * (wr - 2), s * (W / 2 + 3)], [-L / 2 + 22 + Math.cos(a) * (wr - 2), wr + Math.sin(a) * (wr - 2), s * (W / 2 + 3)], 0.9, 5), [0.55, 0.5, 0.45]));
    }
  }
  pb.add('iron', paint(rod([-L / 2 + 22, wr, -W / 2 - 6], [-L / 2 + 22, wr, W / 2 + 6], 1.4, 6), [0.3, 0.3, 0.3]));
  pb.weather((x, y) => lerp(0.75, 1, smooth(0, 16, y)));
  pb.box([-L / 2 - 4, 0, -W / 2 - 6], [L / 2 + 10, deck + 14, W / 2 + 6], 'wood');
  return pb.finish();
}

/** waterTank(variant): 0 big riveted steel tank on a braced steel stand (landmark, ~260 tall);
 *  1 rooftop galvanised drum on short legs; 2 black poly tank. */
export function waterTank(variant = 0) {
  const pb = new PropBuilder('waterTank', String(variant));
  if (variant === 0) {
    const R = 54, H = 70, leg = 190;
    const body = lathe([[0.01, leg, true], [R, leg, true], [R, leg + H, true], [R * 0.6, leg + H + 14], [0.01, leg + H + 18]], 20);
    uvXform(body, 1 / 48, 1 / 48);
    pb.add('paint:rust:0.45', body, null, [1, 1, 1]);
    for (let k = 1; k < 4; k++) { const ring = new THREE.TorusGeometry(R + 0.4, 1, 4, 24); ring.rotateX(Math.PI / 2); ring.translate(0, leg + k * H / 4, 0); pb.add('iron', ring, null, [0.35, 0.3, 0.28]); }
    for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      pb.add('iron', paint(rod([sx * R * 0.8, 0, sz * R * 0.8], [sx * R * 0.6, leg, sz * R * 0.6], 3, 6), [0.32, 0.3, 0.28]));
    }
    for (let k = 0; k < 4; k++) {
      const y0 = 10 + k * 45, y1 = y0 + 45;
      const f = (y) => lerp(0.8, 0.6, y / leg) * R;
      for (const [a, b] of [[[-1, -1], [1, -1]], [[1, -1], [1, 1]], [[1, 1], [-1, 1]], [[-1, 1], [-1, -1]]]) {
        pb.add('iron', paint(rod([a[0] * f(y0), y0, a[1] * f(y0)], [b[0] * f(y1), y1, b[1] * f(y1)], 1, 4), [0.32, 0.3, 0.28]));
        pb.add('iron', paint(rod([a[0] * f(y1), y1, a[1] * f(y1)], [b[0] * f(y1), y1, b[1] * f(y1)], 1.2, 4), [0.32, 0.3, 0.28]));
      }
    }
    // ladder
    for (const s of [-1, 1]) pb.add('iron', paint(rod([R * 0.75 + 8, 0, s * 8], [R + 4, leg + H, s * 8], 0.9, 4), [0.3, 0.3, 0.3]));
    for (let y = 12; y < leg + H; y += 14) { const t = y / (leg + H); pb.add('iron', paint(rod([lerp(R * 0.75 + 8, R + 4, t), y, -8], [lerp(R * 0.75 + 8, R + 4, t), y, 8], 0.6, 4), [0.3, 0.3, 0.3])); }
    pb.box([-R * 0.85, 0, -R * 0.85], [R * 0.85, leg + H, R * 0.85], 'metal');
  } else {
    const R = variant === 1 ? 22 : 20, H = variant === 1 ? 40 : 38, leg = variant === 1 ? 18 : 4;
    const body = variant === 1
      ? lathe([[0.01, leg, true], [R, leg, true], [R, leg + H, true], [0.01, leg + H + 2]], 16)
      : lathe([[0.01, leg, true], [R * 0.9, leg, true], [R, leg + 4], [R, leg + H * 0.85], [R * 0.6, leg + H], [R * 0.3, leg + H + 3, true], [0.01, leg + H + 3]], 16);
    uvXform(body, 1 / 32, 1 / 32);
    pb.add(variant === 1 ? 'galv' : 'paint:black:0.05', body, null, [1, 1, 1]);
    if (variant === 1) for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) pb.add('iron', paint(cbox([sx * 14 - 1.5, 0, sz * 14 - 1.5], [sx * 14 + 1.5, leg, sz * 14 + 1.5], 0.1), [0.35, 0.33, 0.3]));
    pb.add('iron', paint(rod([R - 2, leg + 6, 0], [R + 10, leg + 6, 0], 0.9, 5), [0.4, 0.4, 0.4]));
  }
  return pb.finish();
}

/** lantern(drop = 30): pierced brass lantern on a chain (origin at the ceiling hook, hangs to -drop). */
export function lantern(drop = 30) {
  const pb = new PropBuilder('lantern', String(drop));
  pb.add('galv:brass', paint(rod([0, 0, 0], [0, -drop + 16, 0], 0.4, 4), [0.6, 0.5, 0.35]));
  const body = lathe([[0.01, 0, true], [3, 0.5], [6, 4], [6.5, 9], [4, 13], [1.5, 16, true], [0.01, 16.5]], 8);
  body.translate(0, -drop, 0);
  uvXform(body, 1 / 8, 1 / 8);
  pb.add('galv:brass', body, null, [0.85, 0.7, 0.45]);
  const bulb = new THREE.SphereGeometry(3.4, 8, 6); bulb.translate(0, -drop + 7, 0);
  pb.add('bulb', bulb, null, [1, 0.9, 0.75]);
  return pb.finish();
}

/** antenna(h = 120): rooftop TV antenna mast with a few cross elements. */
export function antenna(h = 120) {
  const pb = new PropBuilder('antenna', String(h)), r = pb.rand;
  pb.add('galv', paint(rod([0, 0, 0], [0, h, 0], 0.9, 5), [0.6, 0.6, 0.6]));
  for (let k = 0; k < 5; k++) {
    const y = h * 0.6 + k * h * 0.08, w = 26 - k * 4;
    pb.add('galv', paint(rod([-w / 2, y, 0], [w / 2, y, 0], 0.4, 4), [0.6, 0.6, 0.6]));
  }
  pb.add('galv', paint(rod([0, h * 0.62, -22], [0, h * 0.62, 22], 0.6, 4), [0.6, 0.6, 0.6]));
  for (const a of [0, 2.1, 4.2]) pb.add('plain:0.6', paint(rod([0, h * 0.5, 0], [Math.cos(a) * 60, 0, Math.sin(a) * 60], 0.2, 3), [0.1, 0.1, 0.1]));
  return pb.finish();
}

/** dyeVat(color): squat plaster vat full of dye (floor; collider = vat). */
export function dyeVat(color = 'indigo') {
  const pb = new PropBuilder('dyeVat', color);
  const R = 22, H = 26;
  const v = lathe([[R * 0.9, 0, true], [R, 2], [R + 1, H, true], [R + 3, H + 1, true], [R + 3, H + 3, true], [R - 2, H + 3, true], [R - 2.5, H - 2, true], [0.01, H - 2.5]], 16);
  uvXform(v, 1 / 48, 1 / 48);
  pb.add('stone:white', v, null, [0.9, 0.86, 0.8]);
  const liquid = disc(R - 2.4, H - 4, 16, 1);
  const PCOL = { indigo: [0.08, 0.1, 0.24], madder: [0.36, 0.06, 0.05], saffron: [0.6, 0.38, 0.06] };
  pb.add('plain:0.08', liquid, null, PCOL[color] || PCOL.indigo);
  // stained rim drips
  const st = new THREE.CylinderGeometry(R + 1.1, R + 1.1, H * 0.5, 16, 1, true); st.translate(0, H * 0.75, 0);
  pb.add('plain:0.9', st, null, (PCOL[color] || PCOL.indigo).map((c) => c * 1.8 + 0.15));
  const ring = []; for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2; ring.push([Math.cos(a) * (R + 3), Math.sin(a) * (R + 3)]); }
  pb.prism(ring, 0, H + 3, 'plaster');
  return pb.finish();
}


/** spill(kind = 'spice'|'produce'|'grain', seed): goods spilled on the floor in front of a stall:
 *  a tipped basket or split sack and a low fan-shaped heap with scattered bits. Walkable. */
export function spill(kind = 'spice', seed = 1) {
  const pb = new PropBuilder('spill', `${kind}:${seed}`), r = pb.rand;
  const col = kind === 'produce' ? [0.85, 0.5, 0.12] : kind === 'grain' ? [0.86, 0.76, 0.52] : r.pick(SPICE_COL);
  // tipped container
  if (kind === 'produce') {
    const b = lathe([[0.01, 0, true], [9, 0.3], [11, 6], [12, 9, true], [11, 9.2, true], [10, 6], [8, 1.2], [0.01, 1.2]], 14);
    b.rotateZ(1.25); b.translate(-8, 11, 0); uvXform(b, 1 / 16, 1 / 6); pb.add('rope', b, null, [1.05, 0.95, 0.78]);
  } else {
    const g = lathe([[0.01, 0, true], [8, 0.5], [9, 8], [8.5, 18], [9.5, 20, true], [0.01, 19]], 12);
    g.rotateZ(1.35); g.translate(-12, 9, 0); uvXform(g, 1 / 24, 1 / 24); pb.add('burlap', g, null, [0.95, 0.9, 0.82]);
  }
  // fan heap
  const n = 10, pos = [0, 3.2, 0], idx = [];
  for (let i = 0; i <= n; i++) { const a = -0.9 + (i / n) * 1.8, R = r.f(16, 26); pos.push(Math.cos(a) * R, 0.2, Math.sin(a) * R); }
  for (let i = 1; i <= n; i++) idx.push(0, i + 1, i);
  const h = new THREE.BufferGeometry(); h.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); h.setIndex(idx); h.computeVertexNormals();
  h.translate(-2, 0, 0);
  pb.add('plain:0.95', h, null, col);
  for (let i = 0; i < 14; i++) {
    const b = kind === 'produce' ? new THREE.IcosahedronGeometry(r.f(2.4, 3.2), 1) : new THREE.IcosahedronGeometry(r.f(0.6, 1.2), 0);
    const a = r.f(-1.2, 1.2), R = r.f(8, 40);
    b.translate(Math.cos(a) * R, kind === 'produce' ? 2.6 : 0.5, Math.sin(a) * R);
    pb.add('plain:0.6', b, null, col.map((c) => c * r.f(0.8, 1.1)));
  }
  return pb.finish();
}
// (landscape props)

// ---- riverbed / landscape -------------------------------------------------------------------------
/** boulder(size = 40, seed): weathered limestone boulder, half bedded in the ground. Collides. */
export function boulder(size = 40, seed = 1) {
  const pb = new PropBuilder('boulder', `${size}:${seed}`), r = pb.rand;
  const g = new THREE.IcosahedronGeometry(1, 2);
  const p = g.attributes.position, sx = r.f(0.9, 1.3), sy = r.f(0.5, 0.75), sz = r.f(0.8, 1.1), sd = r.f(0, 50);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    // rounded, with flat bedding planes and a few chipped facets
    let k = 1 + (vn(x * 2.2 + sd, y * 2.2 + z * 1.7) - 0.5) * 0.35;
    const strata = Math.round(y * 4) / 4; const yy = lerp(y, strata, 0.35);
    p.setXYZ(i, x * size * sx * k, Math.max(-0.25, yy) * size * sy * k + size * sy * 0.2, z * size * sz * k);
  }
  g.computeVertexNormals();
  boxUV(g, 1 / 48, [r.f(0, 1), r.f(0, 1)]);
  pb.add('stone:sand', g, null, [0.95, 0.9, 0.82]);
  pb.weather((x, y) => lerp(0.68, 1.02, smooth(-2, size * 0.5, y)));
  const ring = []; for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; ring.push([Math.cos(a) * size * sx * 0.8, Math.sin(a) * size * sz * 0.8]); }
  pb.prism(ring, 0, size * sy * 0.95, 'rock');
  return pb.finish();
}

/** reeds(r = 22, h = 54, seed): clump of dry riverbed reeds / grass blades (no collider). */
export function reeds(R = 22, h = 54, seed = 1) {
  const pb = new PropBuilder('reeds', `${R}:${h}:${seed}`), r = pb.rand;
  const n = Math.round(R * 2.6);
  const pos = [], nrm = [], col = [], idx = [];
  for (let i = 0; i < n; i++) {
    const a = r.f(0, Math.PI * 2), rr = Math.sqrt(r.f(0, 1)) * R;
    const bx = Math.cos(a) * rr, bz = Math.sin(a) * rr;
    const H = h * r.f(0.45, 1.1), w = r.f(0.6, 1.3), lean = r.f(0.1, 0.45), la = a + r.f(-0.6, 0.6);
    const segs = 4, b0 = pos.length / 3;
    const dry = r.f(0, 1), c = [lerp(0.62, 0.78, dry), lerp(0.56, 0.66, dry), lerp(0.36, 0.44, dry)];
    for (let k = 0; k <= segs; k++) {
      const t = k / segs, bend = lean * t * t * H;
      const cx = bx + Math.cos(la) * bend, cz = bz + Math.sin(la) * bend, cy = H * t;
      const ww = w * (1 - t * 0.9);
      const px = -Math.sin(la) * ww, pz = Math.cos(la) * ww;
      pos.push(cx - px, cy, cz - pz, cx + px, cy, cz + pz);
      for (let q = 0; q < 2; q++) { nrm.push(Math.cos(la) * 0.4, 0.9, Math.sin(la) * 0.4); const k2 = lerp(0.65, 1.05, t); col.push(c[0] * k2, c[1] * k2, c[2] * k2); }
      if (k) { const j = b0 + (k - 1) * 2; idx.push(j, j + 1, j + 3, j, j + 3, j + 2, j, j + 3, j + 1, j, j + 2, j + 3); }
    }
    // seed head on the tall ones
    if (H > h * 0.85) { const sh = new THREE.ConeGeometry(1.2, 7, 5); sh.translate(bx + Math.cos(la) * lean * H, H + 2, bz + Math.sin(la) * lean * H); pb.add('plain:0.9', sh, null, [0.55, 0.45, 0.32]); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(pos.length / 3 * 2), 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  pb.add('plain:0.9', g);
  return pb.finish();
}

/** banner(w = 72, h = 200, emblem = 'wardens'|'plain', color = 'indigo'): long cloth banner on a
 *  timber pole bracket (wall prop, top edge at y = 0, hangs to -h, swallow-tailed hem). */
export function banner(w = 72, h = 200, emblem = 'wardens', color = 'indigo') {
  const pb = new PropBuilder('banner', `${w}:${h}:${emblem}:${color}`);
  const nx = 8, ny = 14, pos = [], uv = [], idx = [];
  for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
    const u = i / nx, v = j / ny;
    // swallow tail: the hem rises toward the middle
    const tail = v === 1 ? 1 - 0.14 * (1 - Math.abs(u - 0.5) * 2) : 1;
    pos.push((u - 0.5) * w, -v * h * (j === ny ? tail : 1), 3 + 1.6 * Math.sin(u * Math.PI * 2 + v * 3) * v + v * 2);
    uv.push(u, 1 - v * (j === ny ? tail : 1));
  }
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const a = j * (nx + 1) + i; idx.push(a, a + 1, a + nx + 1, a + 1, a + nx + 2, a + nx + 1); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  pb.add(`banner:${emblem}:${color}`, g, null, [1, 1, 1]);
  pb.add('wood:door', paint(rod([-w / 2 - 8, 1.5, 3], [w / 2 + 8, 1.5, 3], 1.8, 6), [0.55, 0.5, 0.45]));
  for (const x of [-w / 2 - 6, w / 2 + 6]) pb.add('iron', paint(cbox([x - 1, -2, 0], [x + 1, 4, 4], 0.1), [0.3, 0.3, 0.3]));
  return pb.finish();
}

/** grove(w = 600, d = 300, n = 60, seed): far-field orchard: rows of small olive crowns (low
 *  poly dark-green blobs on stub trunks) for the hill terraces. No colliders. */
export function grove(w = 600, d = 300, n = 60, seed = 1) {
  const pb = new PropBuilder('grove', `${w}:${d}:${n}:${seed}`), r = pb.rand;
  const rows = Math.max(1, Math.round(d / 60)), per = Math.max(1, Math.round(n / rows));
  for (let j = 0; j < rows; j++) for (let i = 0; i < per; i++) {
    if (r.f(0, 1) < 0.12) continue;
    const x = -w / 2 + (i + 0.5) * w / per + r.f(-10, 10), z = -d / 2 + (j + 0.5) * d / rows + r.f(-8, 8);
    const s = r.f(18, 30);
    const c = new THREE.IcosahedronGeometry(1, 0); c.scale(s, s * 0.7, s); c.translate(x, s * 1.1, z);
    const k = r.f(0.75, 1.05);
    pb.add('foliage', c, null, [0.3 * k, 0.36 * k, 0.22 * k]);
    const t = new THREE.CylinderGeometry(2.5, 3.5, s * 0.8, 4); t.translate(x, s * 0.4, z);
    pb.add('foliage', t, null, [0.3, 0.26, 0.2]);
  }
  return pb.finish();
}

export const MARKET_BUILDERS = { spill, boulder, reeds, banner, grove, shadeTree, oliveTree, bougainvillea, stall, sacks, basket, rug, clothLine, shopSign, handCart, waterTank, lantern, antenna, dyeVat };
