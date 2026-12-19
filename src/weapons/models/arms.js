// First-person arms: one skinned hand + forearm rig per side, rigidly bound (each part to a
// bone), posed per weapon with finger-curl presets. The left arm is the right rig mirrored by
// its mount (scale.x = -1), so poses are authored once.
//
// Hand space (right hand): origin at the wrist centre, fingers toward -Z, back of the hand +Y,
// thumb on -X. The `arm` bone points +Z toward the elbow and is aimed every frame.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as G from './geo.js';
import { getMaterial } from './materials.js';
import { vmStyle } from './style.js';
import { template as classicTemplate } from './arms_classic.js';

const DEG = Math.PI / 180;
// finger: knuckle position, segment lengths, radii (base, mid, tip), splay (deg about Y)
const FINGERS = [
  { k: [-1.02, 0.02, -3.45], L: [1.6, 0.96, 0.78], R: [0.35, 0.3, 0.26, 0.21], splay: 5 },
  { k: [-0.34, 0.06, -3.62], L: [1.76, 1.08, 0.82], R: [0.36, 0.31, 0.27, 0.22], splay: 1 },
  { k: [0.34, 0.0, -3.5], L: [1.66, 1.02, 0.8], R: [0.34, 0.29, 0.25, 0.2], splay: -3 },
  { k: [0.96, -0.12, -3.16], L: [1.28, 0.78, 0.7], R: [0.3, 0.25, 0.22, 0.18], splay: -8 },
];
const THUMB = { base: [-0.9, -0.32, -0.8], L: [1.5, 1.18, 0.98], R: [0.44, 0.37, 0.34, 0.3] };
// Thumb metacarpal rest frame: the bone points along `dir` (forward, thumb-side, palmar) and
// flexes (rotation about its local X) toward `curl` — across the palm, i.e. opposition.
const THUMB_DIR = [-0.62, -0.42, -0.66], THUMB_CURL = [0.85, -0.45, -0.3];
function thumbRest() {
  const d = new THREE.Vector3(...THUMB_DIR).normalize();
  const c = new THREE.Vector3(...THUMB_CURL).normalize();
  const z = d.clone().negate();
  const y = c.clone().addScaledVector(d, -c.dot(d)).normalize().negate();
  const x = new THREE.Vector3().crossVectors(y, z);
  const e = new THREE.Euler().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
  return [e.x / DEG, e.y / DEG, e.z / DEG];
}
const THUMB_REST = thumbRest();

// Faction gloves + sleeves.
//   Wardens: slate stretch-fabric backs, dark goatskin palms and finger sides, a padded leather
//            knuckle strip, slate-blue uniform sleeve with a buttoned cuff.
//   Raiders: sun-faded canvas backs with oiled-leather palms, open (fingerless) tips, a leather
//            knuckle strap, long-shirt sleeve with indigo cloth wound round the forearm.
const STYLE = {
  CT: { glove: 'glove_w', palm: 'palm_w', knuckle: 'palm_w', sleeve: 'sleeve_w', bareTips: 0, skin: 'skin', cuff: 'glove_w', seam: 'palm_w', thread: 'thread_w' },
  T: { glove: 'glove_r', palm: 'palm_r', knuckle: 'palm_r', sleeve: 'sleeve_r', wrap: 'wrap_r', bareTips: 1, skin: 'skin', cuff: 'glove_r', seam: 'palm_r', thread: 'thread_r' },
};

/**
 * Stitched seam from a to b (bone-local): a shallow welt (two panel edges pressed together, shaded
 * dark in the join) with raised thread dashes along it — relief, not a painted line.
 */
function seamLine(sb, st, bone, bindM, a, b, scale = 1) {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A), len = d.length();
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, -1), d.clone().normalize());
  const at = (t, off = [0, 0, 0]) => new THREE.Matrix4().compose(A.clone().addScaledVector(d, t), q, new THREE.Vector3(1, 1, 1)).multiply(new THREE.Matrix4().makeTranslation(...off));
  for (const sx of [-1, 1]) sb.add(st.glove, G.capsule(0.03 * scale, len * 0.96, { cap: 2, rad: 5 }), bone, bindM, { m: at(0.5, [sx * 0.035 * scale, 0, 0]), c: 0xd4d4d4 });
  const n = Math.max(2, Math.round(len / (0.15 * scale)));
  for (let k = 0; k < n; k++) sb.add(st.thread, G.capsule(0.016 * scale, 0.065 * scale, { cap: 1, rad: 4 }), bone, bindM, { m: at((k + 0.5) / n, [0, 0.03 * scale, 0]) });
}

// Tapered capsule along -Z from 0 (radius r0) to L (radius r1), flattened dorsally.
function phalanx(r0, r1, L, flat = 0.86, tip = false) {
  const prof = [];
  const n = 4;
  for (let i = 0; i <= n; i++) { const a = -Math.PI / 2 + (i / n) * Math.PI / 2; prof.push([r0 * Math.cos(a), r0 * Math.sin(a)]); }
  // shaft: bulge near the base joint, slight waist, flare into the next joint
  // knuckle break: the joint pad, a pinched crease just past it, a slim shaft, and the next
  // joint swelling (fingers read as segments, not sausages)
  prof.push([r0 * 1.04, L * 0.07], [r0 * 0.83, L * 0.19], [(r0 + r1) * 0.5 * 0.88, L * 0.5], [r1 * 0.9, L * 0.74], [r1 * 1.04, L * 0.9]);
  const tr = tip ? r1 * 1.06 : r1;
  for (let i = 0; i <= n; i++) { const a = (i / n) * Math.PI / 2; prof.push([tr * Math.cos(a), L + tr * Math.sin(a) * (tip ? 1.2 : 1)]); }
  const g = G.lathe(prof, 16, { crease: 80 });
  g.scale(1, flat, 1);
  if (tip) G.deform(g, (v) => { const u = -v.z; if (u > L * 0.3 && v.y < 0) v.y *= 1 - 0.18 * Math.min(1, (u - L * 0.3) / (L * 0.6)); }, 80);
  return g;
}

/**
 * Two-tone glove wear along a gloved phalanx (raw lathe coords: -z along the finger, +y dorsal):
 * dark grime in the joint gap and the crease just past the knuckle pad, a rubbed/paled dorsal
 * knuckle, a slightly darker palmar side. Gives each segment a visible break at gameplay FOV.
 */
function jointShade(r0, L, j) {
  return (v) => {
    const u = -v.z / L, dors = v.y / r0;
    const crease = Math.exp(-(((u - 0.21) / 0.07) ** 2));
    const gap = Math.max(0, 1 - u / 0.05) * 0.8 + Math.max(0, (u - 1.0) / 0.25) * (j === 2 ? 0 : 0.6);
    let k = 1 - 0.62 * crease * (0.6 + 0.4 * Math.max(0, dors)) - 0.42 * Math.min(1, gap);
    if (dors < -0.2) k *= 0.86;
    const rub = Math.max(0, dors - 0.35) * Math.exp(-(((u - 0.08) / 0.1) ** 2)) * (j === 0 ? 1.0 : 0.6);
    return [k * (1 + 0.32 * rub), k * (1 + 0.27 * rub), k * (1 + 0.2 * rub)];
  };
}

class SkinBuilder {
  constructor() { this.byMat = new Map(); }
  add(mat, geo, bone, bindM, o = {}) {
    const g = G.ensureEdge(geo.clone());
    // optional per-vertex shade (rgb multiplier, may exceed 1) from the raw, pre-transform shape:
    // painted creases / rubbed highlights that keep reading once normal detail is sub-pixel
    let shade = null;
    if (o.shade) {
      const p0 = g.attributes.position, v = new THREE.Vector3();
      shade = new Float32Array(p0.count * 3);
      for (let i = 0; i < p0.count; i++) { const s = o.shade(v.fromBufferAttribute(p0, i)); shade[i * 3] = s[0]; shade[i * 3 + 1] = s[1]; shade[i * 3 + 2] = s[2]; }
    }
    if (o.m) g.applyMatrix4(o.m);
    g.applyMatrix4(bindM);
    // box-projected uvs in bone-local-ish inches
    const p = g.attributes.position, n = p.count;
    const uv = new Float32Array(n * 2), col = new Float32Array(n * 3), si = new Uint16Array(n * 4), sw = new Float32Array(n * 4);
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), nn = new THREE.Vector3(), t = new THREE.Vector3();
    for (let i = 0; i < n; i += 3) {
      a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1); c.fromBufferAttribute(p, i + 2);
      nn.subVectors(c, b).cross(t.subVectors(a, b));
      const ax = Math.abs(nn.x), ay = Math.abs(nn.y), az = Math.abs(nn.z);
      for (let k = 0; k < 3; k++) {
        const q = k === 0 ? a : k === 1 ? b : c;
        let u, v;
        if (ax >= ay && ax >= az) { u = q.z; v = q.y; } else if (ay >= az) { u = q.z; v = q.x; } else { u = q.x; v = q.y; }
        uv[(i + k) * 2] = u; uv[(i + k) * 2 + 1] = v;
      }
    }
    const tint = o.c ? new THREE.Color(o.c) : new THREE.Color(1, 1, 1);
    const own = g.attributes.color && g.attributes.color.itemSize === 3 ? g.attributes.color : null;
    for (let i = 0; i < n; i++) {
      col[i * 3] = tint.r; col[i * 3 + 1] = tint.g; col[i * 3 + 2] = tint.b;
      if (own) { col[i * 3] *= own.getX(i); col[i * 3 + 1] *= own.getY(i); col[i * 3 + 2] *= own.getZ(i); }
      if (shade) { col[i * 3] *= shade[i * 3]; col[i * 3 + 1] *= shade[i * 3 + 1]; col[i * 3 + 2] *= shade[i * 3 + 2]; }
      si[i * 4] = bone; sw[i * 4] = 1;
    }
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
    g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
    let l = this.byMat.get(mat);
    if (!l) this.byMat.set(mat, (l = []));
    l.push(g);
  }
  build() {
    const geos = [], mats = [];
    for (const [k, l] of this.byMat) { geos.push(mergeGeometries(l, false)); mats.push(getMaterial(k)); }
    const geo = mergeGeometries(geos, true);
    contactAO(geo);
    return { geo, mats };
  }
}

/**
 * Rest-pose contact occlusion into the vertex colours: surface of a DIFFERENT bone lying just
 * above a vertex (finger beside finger, finger on palm, cuff on wrist, wrap over sleeve) darkens
 * it, so fingers separate visually instead of merging into a mitten.
 */
function contactAO(geo) {
  const P = geo.attributes.position, Nn = geo.attributes.normal, C = geo.attributes.color, S = geo.attributes.skinIndex;
  const n = P.count, R = 0.42, ci = (x) => Math.floor(x / R);
  const hash = new Map();
  for (let i = 0; i < n; i += 3) {   // a third of the vertices is plenty as an occluder set
    const k = ci(P.getX(i)) + ',' + ci(P.getY(i)) + ',' + ci(P.getZ(i));
    let l = hash.get(k); if (!l) hash.set(k, (l = [])); l.push(i);
  }
  for (let i = 0; i < n; i++) {
    const b = S.getX(i);
    if (b === 1) continue;   // forearm/sleeve bone: no receivers (only the hand needs separating)
    const px = P.getX(i), py = P.getY(i), pz = P.getZ(i), qx = Nn.getX(i), qy = Nn.getY(i), qz = Nn.getZ(i);
    const X = ci(px), Y = ci(py), Z = ci(pz);
    let c = 0;
    for (let a = -1; a <= 1; a++) for (let e = -1; e <= 1; e++) for (let f = -1; f <= 1; f++) {
      const l = hash.get((X + a) + ',' + (Y + e) + ',' + (Z + f));
      if (!l) continue;
      for (const o of l) {
        if (S.getX(o) === b) continue;
        const dx = P.getX(o) - px, dy = P.getY(o) - py, dz = P.getZ(o) - pz;
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 > R * R) continue;
        const h = dx * qx + dy * qy + dz * qz;
        if (h < 0.0) continue;
        const d = Math.sqrt(d2);
        c += (1 - d / R) * Math.min(1, h / (d + 1e-4) + 0.2);
      }
    }
    const k = 1 - 0.6 * Math.min(1, c * 0.18);
    C.setXYZ(i, C.getX(i) * k, C.getY(i) * k, C.getZ(i) * k);
  }
  C.needsUpdate = true;
}

const cache = new Map();
/** Sleeve radius (before the 0.84 vertical squash) at distance u up the forearm. */
const sleeveR = (u) => 1.55 + 0.05 * (u - 2) - 0.0012 * (u - 2) * (u - 2);

/** Builds the (unposed) rig template for a team; returns { geo, mats, bones: [{name, parent, pos, rot}] }. */
function template(team) {
  if (cache.has(team)) return cache.get(team);
  const st = STYLE[team] || STYLE.CT;
  const bones = [];
  const add = (name, parent, pos, rot = [0, 0, 0]) => { bones.push({ name, parent, pos, rot }); return bones.length - 1; };
  const root = add('hand', -1, [0, 0, 0]);
  const arm = add('arm', root, [0, 0, 0]);
  const fingerIdx = FINGERS.map((f, i) => {
    const b0 = add(`f${i}0`, root, f.k, [0, f.splay, 0]);
    const b1 = add(`f${i}1`, b0, [0, 0, -f.L[0]]);
    const b2 = add(`f${i}2`, b1, [0, 0, -f.L[1]]);
    return [b0, b1, b2];
  });
  const t0 = add('t0', root, THUMB.base, THUMB_REST);
  const t1 = add('t1', t0, [0, 0, -THUMB.L[0]]);
  const t2 = add('t2', t1, [0, 0, -THUMB.L[1]]);

  // rest world matrices (relative to hand root)
  const world = bones.map(() => new THREE.Matrix4());
  const q = new THREE.Quaternion(), e = new THREE.Euler();
  bones.forEach((b, i) => {
    const local = new THREE.Matrix4().compose(new THREE.Vector3(...b.pos), q.setFromEuler(e.set(b.rot[0] * DEG, b.rot[1] * DEG, b.rot[2] * DEG)), new THREE.Vector3(1, 1, 1));
    world[i] = b.parent < 0 ? local : world[b.parent].clone().multiply(local);
  });

  const sb = new SkinBuilder();
  const M = (p = [0, 0, 0], r = [0, 0, 0], s = [1, 1, 1]) => new THREE.Matrix4().compose(new THREE.Vector3(...p),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(r[0] * DEG, r[1] * DEG, r[2] * DEG)), new THREE.Vector3(...s));

  // --- palm (top-view outline, extruded in Y with a fat bevel => pillowy) ---
  // outline in (x, u) with u = distance toward the fingers
  const palmPts = [
    [-0.95, -0.3, 0.45], [0.92, -0.3, 0.5], [1.3, 2.6, 0.6], [1.2, 3.25, 0.35], [0.65, 3.62, 0.35],
    [-0.3, 3.75, 0.35], [-1.15, 3.55, 0.4], [-1.4, 2.8, 0.45], [-1.33, 1.2, 0.5],
  ];
  const palmGeo = G.deform(G.top(palmPts, 1.0, { bevel: 0.32, bseg: 4, cseg: 4 }), (v) => {
    // dorsal arch across the knuckles (rounded back of the hand) and thinning toward the fingers
    v.y += -(v.y > 0 ? 0.2 : 0.06) * v.x * v.x;
    const u = -v.z;
    if (v.y < 0) v.y *= 1 - 0.18 * Math.max(0, (u - 2.2) / 1.6);
    if (v.y > 0) v.y *= 0.92;
  }, 70);
  sb.add(st.glove, palmGeo, root, world[root], { m: M([0, -0.04, 0]) });
  // leather palm patch (palmar side), conforming to the palm surface
  const pp = G.deform(G.top(palmPts.map((p) => [p[0] * 0.9, p[1] * 0.92 + 0.15, 0.3]), 0.12, { bevel: 0.05, bseg: 2, cseg: 3 }), (v) => { v.y -= 0.05 * v.x * v.x; }, 70);
  sb.add(st.palm, pp, root, world[root], { m: M([0, -0.5, 0]) });
  // hypothenar pad on the pinky edge of the palm
  sb.add(st.palm, G.sphere(0.48, 14, 10), root, world[root], { m: M([0.86, -0.24, -1.55], [0, 0, 0], [0.75, 0.8, 1.9]) });
  // knuckles
  // knuckle row: the metacarpal heads raise the glove shell into four distinct bumps, each
  // capped by a moulded leather pad on a stitched strap (valleys between them shaded darker)
  const dorsal = (x) => 0.43 - 0.2 * x * x;   // back-of-hand height across the knuckle line
  FINGERS.forEach((f, i) => {
    const x = f.k[0], y = dorsal(x) - 0.06, z = f.k[2] + 0.28;
    sb.add(st.glove, G.sphere(f.R[0] * 0.95, 14, 10), root, world[root], { m: M([x, y - 0.06, z], [0, 0, 0], [1.05, 0.6, 1.1]) });
    if (st.knuckle) {
      const pad = G.deform(G.sphere(f.R[0] * 0.9, 16, 8, { tLen: Math.PI / 2 }), (v) => { v.y *= 0.62; }, 70);
      sb.add(st.knuckle, pad, root, world[root], { m: M([x, y + 0.04, z], [-8, 0, 0], [1.0, 1, 1.1]), shade: (v) => { const k = 0.8 + 0.25 * Math.min(1, Math.max(0, v.y / (f.R[0] * 0.6))); return [k, k, k]; } });
    }
  });
  if (st.knuckle) {
    // strap under the pads + stitched seams down the back of the hand (welt + thread dashes)
    const strip = G.deform(G.box(2.6, 0.07, 0.5, { r: 0.03 }), (v) => { v.y -= 0.2 * v.x * v.x; v.z += 0.11 * v.x; }, 60);
    sb.add(st.knuckle, strip, root, world[root], { m: M([-0.02, 0.43, -3.15], [4, 0, -1]), c: 0xb0b0b0 });
    for (const x of [-0.62, 0.0, 0.62]) seamLine(sb, st, root, world[root], [x, dorsal(x) + 0.02, -0.5], [x * 1.05, dorsal(x) + 0.03, -2.75]);
  }
  // --- fingers ---
  FINGERS.forEach((f, i) => {
    for (let j = 0; j < 3; j++) {
      const bare = j >= 3 - st.bareTips;
      const mat = bare ? st.skin : st.glove;
      // bare (fingerless) tips are slimmer than the gloved segments
      const r0 = bare ? f.R[j] * 0.8 : f.R[j] + 0.03, r1 = bare ? f.R[j + 1] * 0.74 : f.R[j + 1] + 0.03;
      sb.add(mat, phalanx(r0, r1, f.L[j], 0.86, j === 2), fingerIdx[i][j], world[fingerIdx[i][j]], bare ? { c: j === 2 ? 0xa89e9a : 0xb8aca6 } : { shade: jointShade(r0, f.L[j], j) });
      if (bare && j === 2) {
        // nail
        sb.add('nail', G.deform(G.box(f.R[3] * 1.3, 0.05, f.L[2] * 0.62, { r: 0.08 }), (v) => { v.y -= 0.35 * v.x * v.x; }, 70),
          fingerIdx[i][j], world[fingerIdx[i][j]], { m: M([0, f.R[3] * 0.84, -f.L[2] * 0.62]) });
      }
      if (!bare && j === 3 - st.bareTips - 1 && st.bareTips) {
        // fingerless cut edge: rolled leather rim
        sb.add(st.glove, G.torus(r1 * 0.98, 0.05, { rs: 6, ts: 14 }), fingerIdx[i][j], world[fingerIdx[i][j]], { m: M([0, 0, -f.L[j] + 0.05], [0, 0, 0], [1, 0.86, 1]) });
      }
      if (!bare) for (const sx of [-1, 1]) {
        sb.add(st.glove, G.capsule(0.03, f.L[j] * 0.85, { cap: 2, rad: 5 }), fingerIdx[i][j], world[fingerIdx[i][j]],
          { m: M([sx * r0 * 0.97, -r0 * 0.1, -f.L[j] * 0.5]), c: 0xb8b8b8 });
      }
      // articulated joints: a dorsal knuckle bump at the base of each segment + a palmar crease
      if (j > 0) {
        sb.add(mat, G.sphere(r0 * 0.82, 10, 6), fingerIdx[i][j], world[fingerIdx[i][j]], { m: M([0, r0 * 0.38, 0.02], [0, 0, 0], [1.0, 0.7, 0.9]) });
        if (!bare) sb.add(st.palm, G.torus(r0 * 0.92, 0.035, { rs: 4, ts: 12, arc: Math.PI }), fingerIdx[i][j], world[fingerIdx[i][j]], { m: M([0, 0, -0.04], [0, 0, 180], [1, 0.85, 1]) });
      }
      // dorsal wrinkle creases across each joint (two short dark arcs) + fingertip cap seam
      if (j > 0) for (const dz of [0.06, 0.16]) sb.add(mat, G.torus(r0 * 0.95, 0.022, { rs: 3, ts: 10, arc: Math.PI * 0.7 }), fingerIdx[i][j], world[fingerIdx[i][j]], { m: M([0, 0, -dz], [0, 0, 36]), c: 0x5a5a5a });
      if (!bare && j === 2) sb.add(st.seam || st.palm, G.torus(f.R[3] * 1.05, 0.03, { rs: 4, ts: 14 }), fingerIdx[i][j], world[fingerIdx[i][j]], { m: M([0, 0, -f.L[2] * 0.55], [0, 0, 0], [1, 0.86, 1]) });
      // leather knuckle pad over the first joint + a stitched seam down the back of each finger
      if (!bare && j === 0) sb.add(st.knuckle || st.palm, G.sphere(1, 14, 6, { tLen: Math.PI / 2 }), fingerIdx[i][j], world[fingerIdx[i][j]], { m: M([0, r0 * 0.74, -f.L[0] * 0.34], [0, 0, 0], [r0 * 0.78, 0.13, f.L[0] * 0.26]), shade: (v) => { const k = 0.78 + 0.3 * Math.max(0, v.y); return [k, k, k]; } });
      if (!bare && j > 0) seamLine(sb, st, fingerIdx[i][j], world[fingerIdx[i][j]], [0, r0 * 0.83, -f.L[j] * 0.2], [0, r1 * 0.86, -f.L[j] * 0.8], 0.6);
      // leather finger pads on the palm side of gloved segments
      if (!bare) sb.add(st.palm, G.deform(G.capsule(r0 * 0.62, f.L[j] * 0.55, { cap: 3, rad: 8 }), (v) => { v.y *= 0.45; }, 70), fingerIdx[i][j], world[fingerIdx[i][j]], { m: M([0, -r0 * 0.6, -f.L[j] * 0.5]) });
    }
    // palm-side finger crease pads (fabric seam at the joints)
    sb.add(st.palm, G.sphere(f.R[1] * 0.85, 10, 6), fingerIdx[i][1], world[fingerIdx[i][1]], { m: M([0, -0.1, -0.02], [0, 0, 0], [0.95, 0.7, 1]) });
  });

  // --- thumb ---
  const tb = [t0, t1, t2];
  for (let j = 0; j < 3; j++) {
    const bare = st.bareTips && j === 2;
    const mat = bare ? st.skin : st.glove;
    sb.add(mat, phalanx(THUMB.R[j] + (bare ? 0 : 0.03), THUMB.R[j + 1] + (bare ? 0 : 0.03), THUMB.L[j], 0.88, j === 2), tb[j], world[tb[j]], bare ? {} : { shade: jointShade(THUMB.R[j], THUMB.L[j], j) });
    if (bare) sb.add('nail', G.deform(G.box(THUMB.R[3] * 1.35, 0.05, THUMB.L[2] * 0.6, { r: 0.08 }), (v) => { v.y -= 0.35 * v.x * v.x; }, 70), tb[j], world[tb[j]], { m: M([0, THUMB.R[3] * 0.86, -THUMB.L[2] * 0.62]) });
  }
  // thenar muscle mass (bound to the thumb metacarpal so it bulges with it)
  sb.add(st.glove, G.sphere(0.5, 14, 10), t0, world[t0], { m: M([0.22, -0.08, -0.5], [0, 0, 0], [1.0, 0.85, 1.5]) });

  // --- wrist + forearm (bound to `arm`, pointing +Z) ---
  const toBack = M([0, 0, 0], [0, 180, 0]);
  const fore = G.lathe([[0.001, 0.4], [0.8, 0.5], [0.95, 0.9], [1.05, 1.8], [1.15, 3.0]], 20, { crease: 80 });
  fore.scale(1, 0.78, 1);
  const cuffLen = team === 'T' ? 1.4 : 2.4;
  sb.add(st.skin, fore, arm, world[arm], { m: toBack });   // wrist gap only; sleeve covers the rest
  {
    // sleeve: compression folds bunched above the cuff (sharp valleys, spiralling and broken up
    // round the arm, not rings), long drape folds further up, gravity sag on the underside.
    // Under a Raider wrap the folds are pressed flat so the cloth never pokes through.
    const wrapped = !!st.wrap;
    const prof = [[1.22, 1.55], [1.48, 1.8]];
    for (let i = 0; i <= 34; i++) { const u = 2.0 + i * 0.3; prof.push([sleeveR(u), u]); }
    const sl = G.lathe(prof, 44, { crease: 80 });
    sl.scale(1, 0.84, 1);
    sb.add(st.sleeve, G.deform(sl, (v) => {
      const a = Math.atan2(v.y, v.x), u = -v.z;
      const near = Math.exp(-Math.max(0, u - 2) * 0.32);
      const ph = u * 2.3 + 0.9 * Math.sin(a * 2 + u * 0.35) + a * 0.85;
      // folds are mostly flat cloth broken by narrow pinched valleys (not rounded rolls)
      const comp = (Math.abs(Math.sin(ph)) ** 0.3 - 0.82) * 0.075 * (0.2 + near) * (0.6 + 0.4 * Math.sin(a * 3 + u));
      const drape = 0.035 * Math.sin(a * 3 + u * 0.18) + 0.02 * Math.sin(a * 7 - u * 0.5);
      const sag = Math.max(0, -Math.sin(a)) * 0.03 * Math.min(1, (u - 2) / 4);
      let f = comp + drape + sag;
      if (wrapped && u < 8.2) f *= 0.25;
      v.x *= 1 + f; v.y *= 1 + f;
    }, 80), arm, world[arm], { m: toBack, shade: wrapped ? (v) => { const u = -v.z, k = u > 1.9 && u < 8.1 ? 0.28 : 1; return [k, k * 0.95, k * 0.92]; } : null });
    // cuff band + velcro tab
    // (no separate cuff band: the glove gauntlet flares over the sleeve end)
    if (team === 'CT') {
      // buttoned cuff tab + button
      sb.add(st.sleeve, G.deform(G.box(0.8, 0.12, 0.75, { r: 0.06 }), (v) => { v.y -= 0.25 * v.x * v.x; }, 70), arm, world[arm], { m: M([-0.5, 1.26, 1.9], [0, 0, 25]), c: 0xb8b8b8 });
      sb.add('dark', G.cyl(0.1, 0.1, 0.06, 10, { axis: 'y' }), arm, world[arm], { m: M([-0.62, 1.36, 1.9], [0, 0, 25]) });
    }
  }
  // gauntlet cuff: snug at the wrist, flaring over the sleeve end into a rolled hem, with a
  // stitched hem seam, a split vent on the thumb side and a strap + buckle over the wrist
  const gEnd = cuffLen + 0.9;                                // flare reaches past the sleeve hem
  const gR = (u) => (u < 0.2 ? 1.1 : 1.1 + 0.48 * Math.pow(Math.min(1, (u - 0.2) / (gEnd - 0.2)), 1.3));
  const gSq = (u) => 0.78 + 0.07 * Math.min(1, Math.max(0, u / gEnd));
  const gprof = [[0.82, -0.75], [0.98, -0.5], [1.08, -0.1]];
  for (let k = 0; k <= 8; k++) { const u = 0.2 + (gEnd - 0.2) * (k / 8); gprof.push([gR(u), u]); }
  gprof.push([gR(gEnd) + 0.06, gEnd + 0.05], [gR(gEnd) + 0.07, gEnd + 0.16], [gR(gEnd) - 0.02, gEnd + 0.22], [gR(gEnd) - 0.12, gEnd + 0.18]);
  const cuff = G.deform(G.lathe(gprof, 32, { crease: 70 }), (v) => { const u = -v.z; v.y *= gSq(u); }, 70);
  sb.add(st.cuff, cuff, arm, world[arm], { m: toBack, shade: (v) => { const u = -v.z, k = u > gEnd ? 0.86 : 1 - 0.1 * Math.max(0, 1 - Math.abs(u - (gEnd - 0.28)) / 0.06); return [k, k, k]; } });
  // stitched hem seam round the flare
  {
    const u = gEnd - 0.28, R = gR(u) + 0.012, n = 46;
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2;
      if (Math.abs(a - Math.PI * 1.05) < 0.25) continue;     // vent
      const p = [Math.cos(a) * R, Math.sin(a) * R * gSq(u), u];
      sb.add(st.thread, G.capsule(0.017, 0.07, { cap: 1, rad: 4 }), arm, world[arm], { m: M(p, [0, 0, a * 180 / Math.PI + 90], [1, 1, 1]).multiply(M([0, 0, 0], [0, 90, 0])) });
    }
  }
  // stitched panel seam down the outer side of the gauntlet
  for (const a of [0.35, 1.95, 3.6, 5.0]) {
    const pt = (u) => { const r = gR(u) + 0.01; return [Math.cos(a) * r, Math.sin(a) * r * gSq(u), u]; };
    seamLine(sb, st, arm, world[arm], pt(0.35), pt(gEnd - 0.4), 0.9);
  }
  // thumb-side split vent: a dark slot with a gusset
  sb.add('dark', G.box(0.05, 0.55, 0.04, { r: 0.015 }), arm, world[arm], { m: M([-gR(gEnd - 0.2) * 1.0, -0.12, gEnd - 0.12], [0, 0, 0]) });
  const sy = gR(1.1) * gSq(1.1);
  sb.add(st.palm, G.deform(G.box(1.25, 0.09, 0.7, { r: 0.05 }), (v) => { v.y -= 0.32 * v.x * v.x; }, 70), arm, world[arm], { m: M([0.1, sy + 0.02, 1.1], [-12, 0, 0]) });
  sb.add('steel', G.box(0.3, 0.08, 0.3, { r: 0.03 }), arm, world[arm], { m: M([0.1, sy + 0.08, 1.1], [-12, 0, 0]) });
  if (st.wrap) {
    // cloth wound up the forearm like a real wrap: a diagonal ribbon (steep enough that the
    // spiral reads), width varying turn to turn, a counter-wound binding layer over the wrist,
    // and the loose end tucked under near the elbow with a short hanging tail
    // rolled-edge section: 14 points round a flattened lens (domed top, soft rolled hems)
    const SEC = [];
    for (let i = 0; i < 14; i++) { const q = (i / 14) * Math.PI * 2; SEC.push([0.5 * Math.cos(q), Math.sin(q) > 0 ? 0.085 * Math.sin(q) ** 0.7 : 0.014 * Math.sin(q)]); }
    const pos = [], idx = [], cols = [];
    // hem shade: the rolled edges sit in the overlap shadow of the next turn (a dark seam, never a
    // bright sheen line)
    const hem = (du) => { const t = Math.min(1, Math.max(0, (Math.abs(du) - 0.3) / 0.2)); const k = 1 - 0.42 * t * t * (3 - 2 * t); return [k, k, k]; };
    const ribbon = (u0, u1, turns, w0, dir, lift, phase) => {
      const N = Math.round(turns * 64), base = pos.length / 3;
      for (let k = 0; k <= N; k++) {
        const t = k / N, u = u0 + (u1 - u0) * t, a = phase + dir * t * turns * Math.PI * 2;
        const end = Math.min(1, t / 0.07, (1 - t) / 0.07);           // tucked, tapered ends
        const tuck = end * end * (3 - 2 * end);
        const w = w0 * (1 + 0.07 * Math.sin(t * turns * 2.1 + phase)) * (0.35 + 0.65 * tuck);
        const r = sleeveR(u) * 1.08 + 0.1 * tuck + lift + 0.012 * t * turns + (0.03 * Math.sin(a * 2.3) + 0.04 * Math.max(0, Math.sin(a * 0.5 + u * 1.3))) * tuck;
        const c = Math.cos(a), sn = Math.sin(a) * 0.86;
        const twist = 0.12 * Math.sin(a * 1.5);          // ribbon edges roll slightly
        for (const [du, dr0] of SEC) { const dr = dr0 * (0.3 + 0.7 * tuck); pos.push(c * (r + dr + du * twist), sn * (r + dr + du * twist), u + du * w); cols.push(...hem(du)); }
        if (k < N) {
          const m = SEC.length, b0 = base + k * m, b1 = b0 + m;
          for (let e = 0; e < m; e++) { const e1 = (e + 1) % m; idx.push(b0 + e, b0 + e1, b1 + e, b0 + e1, b1 + e1, b1 + e); }
        }
      }
    };
    ribbon(2.1, 7.9, 4.6, 1.72, 1, 0, 0.3);         // main spiral (width ~1.35x pitch: turns overlap)
    ribbon(2.0, 3.4, 1.6, 0.9, -1, 0.09, 2.1);      // counter-wound wrist binding
    // loose tail: tucked end hanging off the elbow side of the wrap
    {
      const base = pos.length / 3, N = 10;
      for (let k = 0; k <= N; k++) {
        const t = k / N, a = 0.3 + 4.6 * Math.PI * 2 - 0.4;
        const r = sleeveR(7.9) * 1.1 + 0.16 + t * 0.15;
        const x = Math.cos(a) * r - t * 0.3, y = Math.sin(a) * r * 0.86 - t * 2.4, z = 7.7 + t * 0.5;
        const w = 0.55 * (1 - 0.3 * t);
        for (const [du, dr] of SEC) { pos.push(x + dr * Math.cos(a), y + dr * 0.3, z + du * w); cols.push(...hem(du)); }
        if (k < N) {
          const m = SEC.length, b0 = base + k * m, b1 = b0 + m;
          for (let e = 0; e < m; e++) { const e1 = (e + 1) % m; idx.push(b0 + e, b0 + e1, b1 + e, b0 + e1, b1 + e1, b1 + e); }
        }
      }
    }
    let rg = new THREE.BufferGeometry();
    rg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    rg.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
    rg.setIndex(idx);
    rg.computeVertexNormals();
    {
      const nn = rg.attributes.normal, p = rg.attributes.position, j = 2;
      if (nn.getX(j) * p.getX(j) + nn.getY(j) * p.getY(j) < 0) {
        for (let i = 0; i < idx.length; i += 3) { const t2 = idx[i + 1]; idx[i + 1] = idx[i + 2]; idx[i + 2] = t2; }
        rg.setIndex(idx); rg.computeVertexNormals();
      }
    }
    rg = rg.toNonIndexed();
    sb.add(st.wrap, rg, arm, world[arm], { m: M() });
  }

  const t = { ...sb.build(), bones };
  cache.set(team, t);
  return t;
}

/** Finger pose presets: per finger [mcp, pip, dip, spread], thumb [[x,y,z], flex1, flex2]. */
export const POSES = {
  relaxed: { f: [[15, 20, 12, 0], [18, 24, 12, 0], [22, 28, 14, 0], [26, 30, 16, 0]], t: [[0, 0, 0], 10, 10] },
  grip: { f: [[48, 85, 45, 0], [82, 100, 55, 0], [86, 100, 55, 0], [88, 96, 52, 0]], t: [[30, 0, 0], 25, 20] },
  trigger: { f: [[-20, 25, 12, 0], [82, 100, 55, 0], [86, 100, 55, 0], [88, 96, 52, 0]], t: [[30, 0, 0], 25, 20] },
  wrap: { f: [[52, 74, 38, 0], [56, 76, 38, 0], [58, 76, 38, 0], [60, 76, 38, 0]], t: [[6, -12, 0], 8, 10] },
  // support hand cradling a handguard from below: low knuckle bend, deep finger curl over the
  // far side, thumb laid forward along the near side (fitted against an AK handguard section)
  cradle: { f: [[27, 111, 57, 0], [29, 112, 57, 0], [30, 112, 57, 0], [31, 110, 56, 0]], t: [[-7.6, 28.6, 12.8], 8, 10] },
  cup: { f: [[35, 55, 28, 0], [38, 58, 30, 0], [40, 60, 30, 0], [44, 62, 32, 0]], t: [[18, 0, 0], 20, 25] },
  pinch: { f: [[30, 55, 25, 0], [55, 80, 40, 0], [70, 90, 45, 0], [78, 90, 48, 0]], t: [[30, 0, 0], 25, 20] },
  flat: { f: [[5, 5, 3, 0], [5, 5, 3, 0], [5, 5, 3, 0], [5, 5, 3, 0]], t: [[-10, 0, 0], 5, 5] },
  fist: { f: [[85, 100, 60, 0], [88, 100, 60, 0], [88, 100, 60, 0], [88, 100, 60, 0]], t: [[40, 0, 0], 30, 30] },
};

/**
 * One posable arm. mount: Object3D whose transform = hand wrist frame (set by the viewmodel).
 */
export class Arm {
  constructor(team, left) {
    const T = vmStyle() === 'classic' ? classicTemplate(team) : template(team);
    this.mount = new THREE.Group();
    this.mount.name = left ? 'arm_L' : 'arm_R';
    if (left) this.mount.scale.x = -1;
    this.bones = T.bones.map((b) => { const bone = new THREE.Bone(); bone.name = b.name; bone.position.set(...b.pos); bone.rotation.set(b.rot[0] * DEG, b.rot[1] * DEG, b.rot[2] * DEG); bone.userData.rest = bone.quaternion.clone(); return bone; });
    T.bones.forEach((b, i) => { if (b.parent >= 0) this.bones[b.parent].add(this.bones[i]); });
    this.root = this.bones[0];
    this.armBone = this.bones[1];
    this.mesh = new THREE.SkinnedMesh(T.geo, T.mats);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = this.mesh.receiveShadow = true;
    this.mount.add(this.root);
    this.mount.add(this.mesh);
    this.mount.updateMatrixWorld(true);   // bone inverses + bind matrix from the same rest state
    this.mesh.bind(new THREE.Skeleton(this.bones));
    this.byName = Object.fromEntries(this.bones.map((b) => [b.name, b]));
    this.elbow = new THREE.Vector3();
    this._pose = { f: FINGERS.map(() => [0, 0, 0, 0]), t: [[0, 0, 0], 0, 0] };
    this._e = new THREE.Euler(); this._q = new THREE.Quaternion();
    this._inv = new THREE.Matrix4(); this._d = new THREE.Vector3(); this._z = new THREE.Vector3(0, 0, 1);
    this.setPose('relaxed');
  }
  /** Blend two presets (a -> b by t) or apply a preset / pose object. */
  setPose(a, b = null, t = 0) {
    const A = typeof a === 'string' ? POSES[a] : a;
    const B = b ? (typeof b === 'string' ? POSES[b] : b) : null;
    const P = this._pose;
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) P.f[i][j] = B ? A.f[i][j] + (B.f[i][j] - A.f[i][j]) * t : A.f[i][j];
    for (let j = 0; j < 3; j++) P.t[0][j] = B ? A.t[0][j] + (B.t[0][j] - A.t[0][j]) * t : A.t[0][j];
    P.t[1] = B ? A.t[1] + (B.t[1] - A.t[1]) * t : A.t[1];
    P.t[2] = B ? A.t[2] + (B.t[2] - A.t[2]) * t : A.t[2];
    this._apply();
  }
  _apply() {
    const P = this._pose, e = this._e, q = this._q;
    for (let i = 0; i < 4; i++) {
      const f = P.f[i];
      for (let j = 0; j < 3; j++) {
        const bone = this.byName[`f${i}${j}`];
        e.set(-f[j] * DEG, j === 0 ? f[3] * DEG : 0, 0);
        bone.quaternion.copy(bone.userData.rest).multiply(q.setFromEuler(e));
      }
    }
    const t0 = this.byName.t0, t1 = this.byName.t1, t2 = this.byName.t2;
    e.set(-P.t[0][0] * DEG, P.t[0][1] * DEG, P.t[0][2] * DEG);
    t0.quaternion.copy(t0.userData.rest).multiply(q.setFromEuler(e));
    e.set(-P.t[1] * DEG, 0, 0); t1.quaternion.copy(t1.userData.rest).multiply(q.setFromEuler(e));
    e.set(-P.t[2] * DEG, 0, 0); t2.quaternion.copy(t2.userData.rest).multiply(q.setFromEuler(e));
  }
  /** Aim the forearm at the elbow point (world space). Call after the mount's matrixWorld is current. */
  aim(elbowWorld) {
    this.root.updateMatrixWorld(true);
    this._inv.copy(this.root.matrixWorld).invert();
    const d = this._d.copy(elbowWorld).applyMatrix4(this._inv).normalize();
    this.armBone.quaternion.setFromUnitVectors(this._z, d);
    this.armBone.updateMatrixWorld(true);
  }
}

/** Build a hand orientation: `across` = index->pinky knuckle direction, `palm` = palm normal
 *  (pointing into the held object). Returns a quaternion for the mount (mirror for left). */
export function handQuat(across, palm, left = false, out = new THREE.Quaternion()) {
  const x = new THREE.Vector3(...across).normalize();
  const y = new THREE.Vector3(...palm).normalize().negate();
  y.addScaledVector(x, -y.dot(x)).normalize();
  if (left) x.negate();
  const z = new THREE.Vector3().crossVectors(x, y);
  const m = new THREE.Matrix4().makeBasis(x, y, z);
  return out.setFromRotationMatrix(m);
}
