// Offline bake: MakeHuman (CC0) base mesh -> compact skinned body on OUR skeleton.
//
//   npm i --prefix /tmp/mhbake meshoptimizer@0.22.0          (MIT; only needed to run the bake)
//   MESHOPT=/tmp/mhbake/node_modules/meshoptimizer/index.module.js \
//   node tools/mhbake.mjs --data <dir with MakeHuman files> [--out assets/models/char]
//
// <dir> holds files fetched from raw.githubusercontent.com/makehumancommunity/makehuman/master/
// makehuman/data/ (see FILES below; all CC0 per LICENSE.md section C / LICENSE.ASSETS.md).
//
// Steps: apply macro + face morph targets per variant -> joint centres from the rig's helper
// vertices -> curl the fingers into a grip fist with the MakeHuman finger bones (linear blend
// skinning) -> map the 163 MakeHuman bones onto our 22 (summed weights) -> per-bone similarity
// transforms that carry each MakeHuman segment onto our bind-pose segment (A-pose, facing +X,
// inches), blended by the mapped weights -> normals on the welded mesh -> meshoptimizer
// simplification to the LOD triangle budgets -> one binary + JSON header.
import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { BIND, BONE, ARM_L, ARM_R, LEG_L, LEG_R } from '../src/player/models/skeleton.js';

const args = Object.fromEntries(process.argv.slice(2).reduce((a, x, i, arr) => (x.startsWith('--') ? a.concat([[x.slice(2), arr[i + 1]]]) : a), []));
const DATA = args.data || '/tmp/mhdata';
const OUT = args.out || 'assets/models/char';
const LOD_TRIS = [+(args.lod0 || 12000), +(args.lod1 || 4200)];
const { MeshoptSimplifier } = await import(process.env.MESHOPT || 'meshoptimizer');
await MeshoptSimplifier.ready;

const rd = (f) => fs.readFileSync(path.join(DATA, f), 'utf8');
// ---- OBJ -------------------------------------------------------------------------------------
const V0 = [], VT = [], FACES = [];
{
  let g = '';
  for (const l of rd('base.obj').split('\n')) {
    if (l.startsWith('v ')) { const p = l.split(/\s+/); V0.push([+p[1], +p[2], +p[3]]); }
    else if (l.startsWith('vt ')) { const p = l.split(/\s+/); VT.push([+p[1], +p[2]]); }
    else if (l.startsWith('g ')) g = l.slice(2).trim();
    else if (l.startsWith('f ')) {
      if (g !== 'body' && g !== 'helper-l-eye' && g !== 'helper-r-eye') continue;
      const c = l.trim().split(/\s+/).slice(1).map((t) => t.split('/').map((x) => +x - 1));
      FACES.push({ g, c });
    }
  }
}
// ---- targets -----------------------------------------------------------------------------------
const tcache = new Map();
function target(name) {
  if (tcache.has(name)) return tcache.get(name);
  const out = [];
  for (const l of rd(name).split('\n')) {
    if (!l || l[0] === '#') continue;
    const p = l.trim().split(/\s+/);
    if (p.length >= 4) out.push([+p[0], +p[1], +p[2], +p[3]]);
  }
  tcache.set(name, out);
  return out;
}
const T = (n) => `targets_macrodetails_${n}.target`, F = (n) => `t_${n}.target`;
const MACRO = [[T('universal-male-young-maxmuscle-averageweight'), 0.55], [T('height_male-young-averagemuscle-averageweight-maxheight'), 0.35],
  [T('proportions_male-young-averagemuscle-averageweight-idealproportions'), 0.6], [F('torso_torso-muscle-pectoral-incr'), 0.3], [F('torso_torso-muscle-dorsi-incr'), 0.4], [F('neck_neck-scale-horiz-incr'), 0.35]];
// six faces (3 per faction): race mix + a few feature targets
const VARIANTS = [
  { name: 'T0', race: { caucasian: 0.45, african: 0.35, asian: 0.2 }, face: { 'nose_nose-hump-incr': 0.6, 'chin_chin-prominent-incr': 0.3, 'cheek_l-cheek-bones-incr': 0.4, 'cheek_r-cheek-bones-incr': 0.4 } },
  { name: 'T1', race: { caucasian: 0.55, african: 0.3, asian: 0.15 }, face: { 'nose_nose-scale-vert-incr': 0.5, 'chin_chin-width-incr': 0.5, 'eyebrows_eyebrows-trans-down': 0.4 } },
  { name: 'T2', race: { caucasian: 0.35, african: 0.55, asian: 0.1 }, face: { 'nose_nose-scale-horiz-incr': 0.4, 'forehead_forehead-nubian-incr': 0.4, 'chin_chin-jaw-drop-incr': 0.2 } },
  { name: 'CT0', race: { caucasian: 0.7, african: 0.15, asian: 0.15 }, face: { 'chin_chin-width-incr': 0.6, 'eyebrows_eyebrows-trans-down': 0.5, 'nose_nose-width1-incr': 0.3 } },
  { name: 'CT1', race: { caucasian: 0.3, african: 0.6, asian: 0.1 }, face: { 'chin_chin-prominent-incr': 0.5, 'cheek_l-cheek-bones-incr': 0.5, 'cheek_r-cheek-bones-incr': 0.5 } },
  { name: 'CT2', race: { caucasian: 0.45, african: 0.1, asian: 0.45 }, face: { 'nose_nose-scale-vert-incr': 0.3, 'forehead_forehead-nubian-incr': 0.3, 'chin_chin-width-incr': 0.3 } },
];
function morphed(vt) {
  const V = V0.map((p) => p.slice());
  const add = (f, w) => { if (!w) return; for (const [i, x, y, z] of target(f)) { V[i][0] += w * x; V[i][1] += w * y; V[i][2] += w * z; } };
  for (const [f, w] of MACRO) add(f, w);
  for (const [r, w] of Object.entries(vt.race)) add(T(`${r}-male-young`), w);
  for (const [f, w] of Object.entries(vt.face)) add(F(f), w);
  return V;
}
// ---- rig ---------------------------------------------------------------------------------------
const SK = JSON.parse(rd('rigs_default.mhskel'));
const MHW = JSON.parse(rd('rigs_default_weights.mhw')).weights;
const MHB = Object.keys(SK.bones);
const joints = (V) => {
  const J = {};
  for (const [k, idx] of Object.entries(SK.joints)) { const s = new THREE.Vector3(); for (const i of idx) s.add(new THREE.Vector3(...V[i])); J[k] = s.multiplyScalar(1 / idx.length); }
  return J;
};
const head = (J, b) => J[b + '____head'], tail = (J, b) => J[b + '____tail'];
// per-MakeHuman-vertex weight lists
const NV0 = V0.length;
const mhW = Array.from({ length: NV0 }, () => []);
for (const [b, list] of Object.entries(MHW)) for (const [i, w] of list) if (i < NV0) mhW[i].push([b, w]);
for (const l of mhW) { const s = l.reduce((a, [, w]) => a + w, 0) || 1; for (const e of l) e[1] /= s; }

// MakeHuman bone -> our bones
function ourBones(b) {
  const sd = b.endsWith('.L') ? '_L' : b.endsWith('.R') ? '_R' : '';
  const n = b.replace(/\.[LR]$/, '');
  if (/^(root|spine05|pelvis)$/.test(n)) return [['pelvis', 1]];
  if (n === 'spine04') return [['spine1', 1]];
  if (n === 'spine03') return [['spine2', 1]];
  if (/^(spine02|spine01|breast)$/.test(n)) return [['chest', 1]];
  if (/^neck0[123]$/.test(n)) return [['neck', 1]];
  if (n === 'clavicle') return [['clav' + sd, 1]];
  if (n === 'shoulder01') return [['clav' + sd, 0.45], ['upperarm' + sd, 0.55]];
  if (/^upperarm0[12]$/.test(n)) return [['upperarm' + sd, 1]];
  if (/^lowerarm0[12]$/.test(n)) return [['forearm' + sd, 1]];
  if (/^(wrist|metacarpal\d|finger\d-\d)$/.test(n)) return [['hand' + sd, 1]];
  if (/^upperleg0[12]$/.test(n)) return [['thigh' + sd, 1]];
  if (/^lowerleg0[12]$/.test(n)) return [['calf' + sd, 1]];
  if (n === 'foot') return [['foot' + sd, 1]];
  if (/^toe\d-\d$/.test(n)) return [['toe' + sd, 1]];
  return [['head', 1]];   // head, jaw, eyes, face muscles, tongue
}

// ---- finger curl (grip fist) in MakeHuman space -----------------------------------------------
const CURL = { 1: [0.35, 0.45, 0.5], 2: [1.05, 1.45, 0.85], 3: [1.1, 1.5, 0.85], 4: [1.15, 1.5, 0.85], 5: [1.2, 1.45, 0.8] };
function handFrameMH(J, s) {
  const w = head(J, 'wrist' + s), f3 = head(J, 'finger3-1' + s), f2 = head(J, 'finger2-1' + s), f5 = head(J, 'finger5-1' + s);
  const x = f3.clone().sub(w).normalize();
  const y = f2.clone().sub(f5); y.addScaledVector(x, -y.dot(x)).normalize();
  const z = new THREE.Vector3().crossVectors(x, y);
  return { w, x, y, z };
}
function curlMatrices(J) {
  const M = {};
  for (const s of ['.L', '.R']) {
    const hf = handFrameMH(J, s);
    // palm side: our mapping keeps right-handedness, so x×y is the back of the right hand and
    // the palm of the left one (see skeleton.js hand frames)
    const palm = hf.z.clone().multiplyScalar(s === '.R' ? -1 : 1);
    for (let f = 1; f <= 5; f++) {
      let parentM = new THREE.Matrix4();
      for (let j = 1; j <= 3; j++) {
        const b = `finger${f}-${j}${s}`;
        const h = head(J, b), t = tail(J, b);
        const dir = t.clone().sub(h).normalize();
        let axis = new THREE.Vector3().crossVectors(dir, palm);
        if (f === 1) axis = new THREE.Vector3().crossVectors(dir, palm.clone().addScaledVector(hf.y, -0.9).normalize());
        axis.normalize();
        const R = new THREE.Matrix4().makeRotationAxis(axis, CURL[f][j - 1]);
        const L = new THREE.Matrix4().makeTranslation(h.x, h.y, h.z).multiply(R).multiply(new THREE.Matrix4().makeTranslation(-h.x, -h.y, -h.z));
        parentM = parentM.clone().multiply(L);
        M[b] = parentM;
      }
    }
  }
  return M;
}
function lbs(V, mats) {
  const out = V.map((p) => p.slice());
  const p = new THREE.Vector3(), acc = new THREE.Vector3(), q = new THREE.Vector3();
  for (let i = 0; i < V.length; i++) {
    let any = false;
    for (const [b] of mhW[i]) if (mats[b]) { any = true; break; }
    if (!any) continue;
    p.set(...V[i]); acc.set(0, 0, 0);
    for (const [b, w] of mhW[i]) { q.copy(p); if (mats[b]) q.applyMatrix4(mats[b]); acc.addScaledVector(q, w); }
    out[i] = [acc.x, acc.y, acc.z];
  }
  return out;
}

// ---- retarget onto our bind skeleton ------------------------------------------------------------
const S = 3.937;   // MakeHuman decimetres -> inches
const conv = (p) => new THREE.Vector3(p.z * S, p.y * S, -p.x * S);   // MH: +Z front, +X left
const B = (n) => BIND[BONE[n]].clone();
function mhTorsoPoint(J, f) {
  // point along the MakeHuman spine polyline (spine05 head .. neck01 head) at height fraction f
  const pts = ['spine05', 'spine04', 'spine03', 'spine02', 'spine01'].map((b) => head(J, b)).concat([head(J, 'neck01')]);
  const y0 = pts[0].y, y1 = pts[pts.length - 1].y, y = y0 + (y1 - y0) * f;
  for (let k = 0; k < pts.length - 1; k++) if (y <= pts[k + 1].y || k === pts.length - 2) { const t = (y - pts[k].y) / (pts[k + 1].y - pts[k].y); return pts[k].clone().lerp(pts[k + 1], t); }
}
function similarity(hm, tm, h, t, g, up = null, upM = null) {
  // maps MH segment (already converted) onto ours: rotate axis onto axis, stretch along it
  const a = tm.clone().sub(hm), b = t.clone().sub(h);
  const k = b.length() / a.length();
  const q = new THREE.Quaternion().setFromUnitVectors(a.clone().normalize(), b.clone().normalize());
  if (up && upM) {
    // twist so the projected reference directions agree (feet / hands / head stay level)
    const ub = b.clone().normalize();
    const u1 = upM.clone().applyQuaternion(q); u1.addScaledVector(ub, -u1.dot(ub)).normalize();
    const u2 = up.clone(); u2.addScaledVector(ub, -u2.dot(ub)).normalize();
    const tw = new THREE.Quaternion().setFromUnitVectors(u1, u2);
    q.premultiply(tw);
  }
  const an = a.clone().normalize();
  // scale: k along the source axis, g across it
  const Sm = new THREE.Matrix4().set(
    g + (k - g) * an.x * an.x, (k - g) * an.x * an.y, (k - g) * an.x * an.z, 0,
    (k - g) * an.y * an.x, g + (k - g) * an.y * an.y, (k - g) * an.y * an.z, 0,
    (k - g) * an.z * an.x, (k - g) * an.z * an.y, g + (k - g) * an.z * an.z, 0,
    0, 0, 0, 1);
  return new THREE.Matrix4().makeTranslation(h.x, h.y, h.z).multiply(new THREE.Matrix4().makeRotationFromQuaternion(q)).multiply(Sm).multiply(new THREE.Matrix4().makeTranslation(-hm.x, -hm.y, -hm.z));
}
function frameMatrix(hmFrame, ourFrame, hm, h, g) {
  // rigid frame-to-frame (hands): R maps MH basis onto ours, uniform scale g
  const Mm = new THREE.Matrix4().makeBasis(hmFrame.x, hmFrame.y, hmFrame.z);
  const Mo = new THREE.Matrix4().makeBasis(ourFrame.x, ourFrame.y, ourFrame.z);
  const R = Mo.multiply(Mm.clone().transpose());
  return new THREE.Matrix4().makeTranslation(h.x, h.y, h.z).multiply(R).multiply(new THREE.Matrix4().makeScale(g, g, g)).multiply(new THREE.Matrix4().makeTranslation(-hm.x, -hm.y, -hm.z));
}
const span = BIND[BONE.neck].y - BIND[BONE.pelvis].y;
const fr = (n) => (BIND[BONE[n]].y - BIND[BONE.pelvis].y) / span;
function boneMatrices(J, g) {
  const C = (p) => conv(p);
  const m = {};
  const tp = (f) => C(mhTorsoPoint(J, f));
  m.pelvis = similarity(tp(0), tp(fr('spine1')), B('pelvis'), B('spine1'), g);
  m.spine1 = similarity(tp(fr('spine1')), tp(fr('spine2')), B('spine1'), B('spine2'), g);
  m.spine2 = similarity(tp(fr('spine2')), tp(fr('chest')), B('spine2'), B('chest'), g);
  m.chest = similarity(tp(fr('chest')), C(head(J, 'neck01')), B('chest'), B('neck'), g);
  m.neck = similarity(C(head(J, 'neck01')), C(head(J, 'head')), B('neck'), B('head'), g);
  // head: rigid (uniform g), upright, MH head joint onto ours
  { const hm = C(head(J, 'head')), h = B('head'); m.head = new THREE.Matrix4().makeTranslation(h.x, h.y, h.z).multiply(new THREE.Matrix4().makeScale(g, g, g)).multiply(new THREE.Matrix4().makeTranslation(-hm.x, -hm.y, -hm.z)); }
  for (const [s, sd, A, L] of [['.L', '_L', ARM_L, LEG_L], ['.R', '_R', ARM_R, LEG_R]]) {
    m['clav' + sd] = similarity(C(head(J, 'clavicle' + s)), C(head(J, 'upperarm01' + s)), B('clav' + sd), B('upperarm' + sd), g);
    m['upperarm' + sd] = similarity(C(head(J, 'upperarm01' + s)), C(head(J, 'lowerarm01' + s)), A.sh, A.el, g);
    m['forearm' + sd] = similarity(C(head(J, 'lowerarm01' + s)), C(head(J, 'wrist' + s)), A.el, A.wr, g, new THREE.Vector3(1, 0, 0), C(handFrameMH(J, s).y).sub(C(new THREE.Vector3())));
    {
      const hf = handFrameMH(J, s);
      const o = new THREE.Vector3();
      const cx = conv(hf.x).sub(conv(o)).normalize(), cy = conv(hf.y).sub(conv(o)).normalize();
      const cz = new THREE.Vector3().crossVectors(cx, cy);
      const xh = A.dF.clone(), yh = new THREE.Vector3(1, 0, 0).addScaledVector(xh, -xh.x).normalize();
      const zh = new THREE.Vector3().crossVectors(xh, yh);
      m['hand' + sd] = frameMatrix({ x: cx, y: cy, z: cz }, { x: xh, y: yh, z: zh }, C(hf.w), A.wr, g);
    }
    m['thigh' + sd] = similarity(C(head(J, 'upperleg01' + s)), C(head(J, 'lowerleg01' + s)), L.hip, L.knee, g, new THREE.Vector3(1, 0, 0), new THREE.Vector3(1, 0, 0));
    m['calf' + sd] = similarity(C(head(J, 'lowerleg01' + s)), C(head(J, 'foot' + s)), L.knee, L.ankle, g, new THREE.Vector3(1, 0, 0), new THREE.Vector3(1, 0, 0));
    m['foot' + sd] = similarity(C(head(J, 'foot' + s)), C(head(J, 'toe3-1' + s)), L.ankle, L.toe, g, new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 1, 0));
    const tdir = L.toe.clone().sub(L.ankle).setY(0).normalize();
    m['toe' + sd] = similarity(C(head(J, 'toe3-1' + s)), C(tail(J, 'toe3-3' + s)), L.toe, L.toe.clone().addScaledVector(tdir, 1.9), g, new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 1, 0));
  }
  return m;
}

// ---- assemble split vertices (position index + uv index) --------------------------------------
const key = new Map(), SPL = [];   // [mhIndex, uvIndex, part]
const TRI = [], EYE_TRI = [];
for (const { g, c } of FACES) {
  const ids = c.map(([vi, ti]) => {
    const k = vi * 65536 + (ti ?? 0);
    let id = key.get(k);
    if (id === undefined) { id = SPL.length; key.set(k, id); SPL.push([vi, ti ?? 0, g === 'body' ? 0 : 1]); }
    return id;
  });
  const dst = g === 'body' ? TRI : EYE_TRI;
  for (let k = 1; k + 1 < ids.length; k++) dst.push(ids[0], ids[k], ids[k + 1]);
}
const NS = SPL.length;
console.log(`split verts ${NS}, body tris ${TRI.length / 3}, eye tris ${EYE_TRI.length / 3}`);

// skin weights per split vertex -> our bones (top 4)
const ourW = SPL.map(([vi]) => {
  const acc = new Map();
  for (const [b, w] of mhW[vi]) for (const [ob, f] of ourBones(b)) acc.set(ob, (acc.get(ob) || 0) + w * f);
  if (!acc.size) acc.set('head', 1);
  const top = [...acc.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4);
  const s = top.reduce((a, [, w]) => a + w, 0);
  return top.map(([b, w]) => [BONE[b], w / s]);
});

// global scale: MakeHuman stature onto ours (head top ~ 70.6")
function bake(vt) {
  let V = morphed(vt);
  let J = joints(V);
  V = lbs(V, curlMatrices(J));
  J = joints(V);
  let ymin = 1e9, ymax = -1e9;
  for (const [vi, , part] of SPL) if (part === 0) { ymin = Math.min(ymin, V[vi][1]); ymax = Math.max(ymax, V[vi][1]); }
  const g = 70.6 / ((ymax - ymin) * S);
  const M = boneMatrices(J, g);
  const Mi = {}; for (const [n, m] of Object.entries(M)) Mi[BONE[n]] = m;
  // retarget the welded MakeHuman vertices once (per mapped weights of their first split copy)
  const firstSplit = new Int32Array(NV0).fill(-1);
  SPL.forEach(([vi], s) => { if (firstSplit[vi] < 0) firstSplit[vi] = s; });
  const P = new Float32Array(NV0 * 3);
  const p = new THREE.Vector3(), q = new THREE.Vector3(), acc = new THREE.Vector3();
  for (let vi = 0; vi < NV0; vi++) {
    const s = firstSplit[vi]; if (s < 0) continue;
    p.copy(conv(new THREE.Vector3(...V[vi]))); acc.set(0, 0, 0);
    for (const [b, w] of ourW[s]) { q.copy(p).applyMatrix4(Mi[b] || Mi[BONE.head]); acc.addScaledVector(q, w); }
    P[vi * 3] = acc.x; P[vi * 3 + 1] = acc.y; P[vi * 3 + 2] = acc.z;
  }
  // welded normals
  const N = new Float32Array(NV0 * 3);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3();
  for (const list of [TRI, EYE_TRI]) for (let t = 0; t < list.length; t += 3) {
    const i0 = SPL[list[t]][0], i1 = SPL[list[t + 1]][0], i2 = SPL[list[t + 2]][0];
    a.fromArray(P, i0 * 3); b.fromArray(P, i1 * 3); c.fromArray(P, i2 * 3);
    n.subVectors(c, b).cross(a.clone().sub(b));
    for (const i of [i0, i1, i2]) { N[i * 3] += n.x; N[i * 3 + 1] += n.y; N[i * 3 + 2] += n.z; }
  }
  const pos = new Float32Array(NS * 3), nrm = new Float32Array(NS * 3);
  SPL.forEach(([vi], s) => {
    pos.set(P.subarray(vi * 3, vi * 3 + 3), s * 3);
    n.fromArray(N, vi * 3).normalize(); nrm[s * 3] = n.x; nrm[s * 3 + 1] = n.y; nrm[s * 3 + 2] = n.z;
  });
  return { pos, nrm, g };
}

const baked = VARIANTS.map((vt) => ({ vt, ...bake(vt) }));
console.log('scales', baked.map((b) => b.g.toFixed(3)).join(' '));
// ---- simplify (shared topology for all variants; decided on variant 0) -----------------------
const base = baked[0].pos;
const idx0 = new Uint32Array(TRI);
const lods = [];
let src = idx0;
for (const target of LOD_TRIS) {
  const [res, err] = MeshoptSimplifier.simplify(src, base, 3, Math.min(src.length, target * 3), 0.05);
  console.log(`LOD ${lods.length}: ${res.length / 3} tris (error ${err.toFixed(4)})`);
  lods.push(Uint32Array.from([...res, ...EYE_TRI]));
  src = res;
}
// compact to the vertices LOD0 uses (LOD1 is a subset)
const used = new Int32Array(NS).fill(-1); let nv = 0;
for (const i of lods[0]) if (used[i] < 0) used[i] = nv++;
for (const l of lods) for (let k = 0; k < l.length; k++) l[k] = used[l[k]];
const pick = (arr, w, T = Float32Array) => { const o = new T(nv * w); for (let s = 0; s < NS; s++) if (used[s] >= 0) for (let c = 0; c < w; c++) o[used[s] * w + c] = arr[s * w + c]; return o; };
const uvAll = new Float32Array(NS * 2), partAll = new Uint8Array(NS), siAll = new Uint8Array(NS * 4), swAll = new Uint8Array(NS * 4);
SPL.forEach(([, ti, part], s) => {
  uvAll[s * 2] = VT[ti][0]; uvAll[s * 2 + 1] = VT[ti][1]; partAll[s] = part;
  // quantise to bytes summing to exactly 255 (largest-remainder), never negative
  const w = ourW[s];
  const q = w.map(([, x]) => Math.floor(x * 255));
  let left = 255 - q.reduce((a, b) => a + b, 0);
  const order = w.map(([, x], k) => [x * 255 - q[k], k]).sort((a, b) => b[0] - a[0]);
  for (let k = 0; left > 0; k = (k + 1) % order.length, left--) q[order[k][1]]++;
  w.forEach(([b], k) => { siAll[s * 4 + k] = b; swAll[s * 4 + k] = q[k]; });
});
const chunks = [], header = { version: 1, source: 'MakeHuman 1.1 base mesh + default rig (CC0)', nv, variants: VARIANTS.map((v) => v.name), attrs: {}, lods: [] };
let off = 0;
const push = (name, arr) => { const b = Buffer.from(arr.buffer, arr.byteOffset, arr.byteLength); header.attrs[name] = { off, len: arr.length, type: arr.constructor.name }; chunks.push(b); off += b.length; const pad = (4 - (off % 4)) % 4; if (pad) { chunks.push(Buffer.alloc(pad)); off += pad; } };
baked.forEach((b, k) => { push(`pos${k}`, pick(b.pos, 3)); push(`nrm${k}`, pick(b.nrm, 3)); });
push('uv', pick(uvAll, 2)); push('part', pick(partAll, 1, Uint8Array)); push('skinIndex', pick(siAll, 4, Uint8Array)); push('skinWeight', pick(swAll, 4, Uint8Array));
lods.forEach((l, k) => { const a = Uint16Array.from(l); push(`index${k}`, a); header.lods.push(a.length / 3); });
fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(path.join(OUT, 'human.bin'), Buffer.concat(chunks));
fs.writeFileSync(path.join(OUT, 'human.json'), JSON.stringify(header, null, 1));
console.log(`wrote ${OUT}/human.bin (${(off / 1024).toFixed(0)} KB), verts ${nv}, tris ${header.lods.join('/')}`);
