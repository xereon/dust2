// Human (MakeHuman-based) agent builder: the anatomical body plus faction garments built as cloth
// shells offset from the real body surface, the classic accessory gear placed against the human
// torso, and head gear shaped on the human head. Produces one MeshBuilder (LOD0 triangles in
// mb.idx, LOD1 triangles in `idx1`), so it goes through the same atlas bake, material, variant
// tints, skeleton, animation and hitbox code as the classic agents.
import * as THREE from 'three';
import { MeshBuilder, normSkin } from './builder.js';
import { STYLE } from './styles.js';
import { LOD_RES, gearHelpers } from './agents.js';
import { BONE, BIND, ARM_L, ARM_R } from './skeleton.js';
import { fbm, vnoise, sstep, clamp01, hex, mix3, set3, folds, stitch, leather, cloth } from './paint.js';

const UVS = 72;            // MakeHuman UV units -> island inches
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const TORSO = [BONE.pelvis, BONE.spine1, BONE.spine2, BONE.chest, BONE.neck, BONE.clav_L, BONE.clav_R];
const UA = [BONE.upperarm_L, BONE.upperarm_R], FA = [BONE.forearm_L, BONE.forearm_R], HAND = [BONE.hand_L, BONE.hand_R];
const THIGH = [BONE.thigh_L, BONE.thigh_R], CALF = [BONE.calf_L, BONE.calf_R];
const FOOT = [BONE.foot_L, BONE.foot_R, BONE.toe_L, BONE.toe_R];

/** Union-find connected components over triangles (shared vertex indices). */
function charts(tris, I) {
  const parent = new Map();
  const find = (a) => { while (parent.get(a) !== a) { parent.set(a, parent.get(parent.get(a))); a = parent.get(a); } return a; };
  const add = (a) => { if (!parent.has(a)) parent.set(a, a); };
  for (const t of tris) {
    const a = I[t], b = I[t + 1], c = I[t + 2];
    add(a); add(b); add(c);
    const ra = find(a), rb = find(b), rc = find(c);
    parent.set(rb, ra); parent.set(find(c), ra);
    void rc;
  }
  const groups = new Map();
  for (const t of tris) { const r = find(I[t]); if (!groups.has(r)) groups.set(r, []); groups.get(r).push(t); }
  return [...groups.values()];
}

/**
 * Hero-shooter proportions for the stylised set: bigger hands and feet, a slightly larger head
 * (each scaled about its joint by the vertex's weight on that bone, so skinning is unchanged).
 * Works in place on a MakeHuman-order position array.
 */
export function heroReshape(P, SI, SW) {
  const nv = P.length / 3;
  const J = { [BONE.hand_L]: [ARM_L.wr, 1.26, 1.26], [BONE.hand_R]: [ARM_R.wr, 1.26, 1.26], [BONE.head]: [BIND[BONE.head], 1.1, 1.1],
    [BONE.foot_L]: [BIND[BONE.foot_L], 1.2, 1.08], [BONE.foot_R]: [BIND[BONE.foot_R], 1.2, 1.08], [BONE.toe_L]: [BIND[BONE.foot_L], 1.2, 1.08], [BONE.toe_R]: [BIND[BONE.foot_R], 1.2, 1.08] };
  for (let i = 0; i < nv; i++) {
    let x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2], dx = 0, dy = 0, dz = 0;
    for (let k = 0; k < 4; k++) {
      const e = J[SI[i * 4 + k]]; const wt = SW[i * 4 + k] / 255; if (!e || !wt) continue;
      const [c, sh, sv] = e;
      dx += wt * (x - c.x) * (sh - 1); dy += wt * (y - c.y) * (sv - 1); dz += wt * (z - c.z) * (sh - 1);
    }
    // broader shoulders: push the upper chest / deltoids outward a little
    const sw = Math.max(0, Math.min(1, (y - 49) / 6)) * Math.max(0, Math.min(1, (Math.abs(z) - 3.5) / 3));
    dz += Math.sign(z) * sw * 0.7;
    P[i * 3] = x + dx; P[i * 3 + 1] = y + dy; P[i * 3 + 2] = z + dz;
  }
  return P;
}

export function buildHumanAgent(team, HA, opts = {}) {
  const key = team === 'CT' ? 'CT' : 'T';
  const S = STYLE[key];
  const stylised = opts.style === 'stylised';
  const vs = HA.variants.filter((v) => v.name.startsWith(key === 'CT' ? 'CT' : 'T'));
  const base = vs[0];
  const { uv: UV, part: PART, si: SI, sw: SW } = HA.raw;
  const P = stylised ? heroReshape(Float32Array.from(base.pos), SI, SW) : base.pos, N = base.nrm;
  const I0 = HA.raw.index[0], I1 = HA.raw.index[1];
  const nv = P.length / 3;
  const pv = (i) => V(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]);
  const w = (i, set) => { let s = 0; for (let k = 0; k < 4; k++) if (set.includes(SI[i * 4 + k])) s += SW[i * 4 + k] / 255; return s; };
  const skinOf = (i) => { const o = []; for (let k = 0; k < 4; k++) if (SW[i * 4 + k]) o.push([SI[i * 4 + k], SW[i * 4 + k] / 255]); return o; };

  // ---- face landmarks from the mesh ---------------------------------------------------------
  const eyes = [V(0, 0, 0), V(0, 0, 0)], ecount = [0, 0];
  for (let i = 0; i < nv; i++) if (PART[i] === 1) { const s = P[i * 3 + 2] < 0 ? 0 : 1; eyes[s].add(pv(i)); ecount[s]++; }
  eyes.forEach((e, s) => e.multiplyScalar(1 / Math.max(1, ecount[s])));
  let eyeR = 0;
  for (let i = 0; i < nv; i++) if (PART[i] === 1) { const s = P[i * 3 + 2] < 0 ? 0 : 1; eyeR = Math.max(eyeR, pv(i).distanceTo(eyes[s])); }
  const eyeY = (eyes[0].y + eyes[1].y) / 2, eyeX = (eyes[0].x + eyes[1].x) / 2;
  let chinY = 1e9, topY = -1e9, faceX = -1e9;
  for (let i = 0; i < nv; i++) {
    if (PART[i] || w(i, [BONE.head]) < 0.6) continue;
    const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2];
    if (Math.abs(z) < 0.7 && x > eyeX - 1.0) chinY = Math.min(chinY, y);
    topY = Math.max(topY, y); faceX = Math.max(faceX, x);
  }
  const headC = V(eyeX - 2.9, eyeY + 0.3, 0);   // skull centre (for angles round the head)
  const LM = { eyes, eyeY, eyeX, eyeR, chinY, topY, faceX, headC, mouthY: chinY + 0.36 * (eyeY - chinY), noseY: chinY + 0.62 * (eyeY - chinY) };
  const headAng = (p) => Math.atan2(-p.z, p.x - headC.x);   // 0 front, +left

  // ---- region tests ---------------------------------------------------------------------------
  const armT = (i, side) => { const A = side < 0 ? ARM_L : ARM_R; const d = A.wr.clone().sub(A.el); return pv(i).sub(A.el).dot(d) / d.lengthSq(); };
  const isHead = (i) => w(i, [BONE.head]) > 0.5;
  const isHand = (i) => w(i, HAND) > 0.5;
  const armSide = (i) => (P[i * 3 + 2] < 0 ? -1 : 1);
  const T_ = key === 'T';
  const G = T_ ? {
    shirtBottom: 33.4, sleeveEnd: 0.9, offTorso: 0.62, offSleeve: 0.78,
    pantsTop: 36.8, bootTop: 8.6, offPants: 0.5, offBoot: 0.34,
  } : {
    shirtBottom: 37.2, sleeveEnd: 0.94, offTorso: 0.5, offSleeve: 0.55,
    pantsTop: 40.2, bootTop: 9.8, offPants: 0.62, offBoot: 0.38,
  };
  // stylised: chunkier garments (bold silhouette blocks)
  if (stylised) for (const k of ['offTorso', 'offSleeve', 'offPants', 'offBoot']) G[k] *= k === 'offBoot' ? 1.8 : 1.45;
  const yOf = (i) => P[i * 3 + 1];
  const inShirt = (i) => {
    if (PART[i] || isHead(i) || isHand(i)) return false;
    if (yOf(i) < G.shirtBottom) return false;
    if (w(i, [BONE.neck]) > 0.5 && yOf(i) > 58.4) return false;
    if (w(i, FA) > 0.3 && armT(i, armSide(i)) > G.sleeveEnd) return false;
    return w(i, TORSO) + w(i, UA) + w(i, FA) > 0.5;
  };
  const inPants = (i) => !PART[i] && yOf(i) < G.pantsTop && yOf(i) > G.bootTop - 0.7 && w(i, [BONE.pelvis, ...THIGH, ...CALF]) > 0.5 && w(i, FOOT) < 0.5;
  const inBoot = (i) => !PART[i] && yOf(i) < G.bootTop && w(i, [...FOOT, ...CALF]) > 0.5;
  const inGlove = (i) => !PART[i] && !T_ && (isHand(i) || (w(i, FA) > 0.3 && armT(i, armSide(i)) > 0.9));
  // head cover lines: height above which the wrap / cap / helmet covers, by angle round the head
  const cover = (front, back) => (i) => {
    if (PART[i] || !isHead(i)) return false;
    const a = Math.abs(headAng(pv(i)));
    return yOf(i) > front + (back - front) * sstep(0.8, 1.9, a);
  };
  const inWrap = cover(eyeY + 0.7, eyeY - 2.1);
  const inVeil = (i) => {
    if (PART[i]) return false;
    const p = pv(i);
    if (w(i, [BONE.neck]) > 0.4 && p.y > 57.2) return true;
    if (!isHead(i)) return false;
    return p.y < eyeY - 0.55 && Math.abs(headAng(p)) < 2.0;
  };
  const inCap = cover(eyeY + 1.25, eyeY + 0.2);
  const inHelmet = cover(eyeY + 0.95, eyeY - 1.1);

  const mb = new MeshBuilder();
  const idx1 = [];
  const bodyTris0 = [], bodyTris1 = [], eyeTris0 = [], eyeTris1 = [];
  for (let t = 0; t < I0.length; t += 3) (PART[I0[t]] ? eyeTris0 : bodyTris0).push(t);
  for (let t = 0; t < I1.length; t += 3) (PART[I1[t]] ? eyeTris1 : bodyTris1).push(t);

  // ---- body (all vertices, chart by chart; covered triangles dropped) -------------------------
  const opaque = T_ ? [inShirt, inPants, inBoot, inWrap, inVeil] : [inShirt, inPants, inBoot, inGlove];
  const covered = new Uint8Array(nv);
  for (let i = 0; i < nv; i++) covered[i] = opaque.some((f) => f(i)) ? 1 : 0;
  const keep = (I, t) => !(covered[I[t]] && covered[I[t + 1]] && covered[I[t + 2]]);
  const perm = new Int32Array(nv).fill(-1);   // body vertex -> mb vertex
  const bodyOrder = [];
  mb.part('body_skin', humanSkinPaint(key, LM), { group: 'core', data: { kind: 'skin' } });
  const pushVert = (i, p, n, u, v, skin) => { mb.pos.push(p.x, p.y, p.z); mb.nrm.push(n.x, n.y, n.z); mb.uv.push(u, v); mb.skin.push(normSkin(skin)); return mb.pos.length / 3 - 1; };
  for (const ch of charts(bodyTris0, I0)) {
    const isl = mb._beginIsland();
    const vset = new Set(); for (const t of ch) { vset.add(I0[t]); vset.add(I0[t + 1]); vset.add(I0[t + 2]); }
    for (const i of vset) {
      if (perm[i] >= 0) continue;
      perm[i] = pushVert(i, pv(i), V(N[i * 3], N[i * 3 + 1], N[i * 3 + 2]), UV[i * 2] * UVS, UV[i * 2 + 1] * UVS, skinOf(i));
      bodyOrder.push(i);
    }
    for (const t of ch) if (keep(I0, t)) mb.idx.push(perm[I0[t]], perm[I0[t + 1]], perm[I0[t + 2]]);
    mb._endIsland(isl);
  }
  // any vertex only LOD1 references (none expected) -> append
  for (let i = 0; i < nv; i++) if (perm[i] < 0 && !PART[i]) { perm[i] = pushVert(i, pv(i), V(N[i * 3], N[i * 3 + 1], N[i * 3 + 2]), 0, 0, skinOf(i)); bodyOrder.push(i); }
  for (const t of bodyTris1) if (keep(I1, t)) idx1.push(perm[I1[t]], perm[I1[t + 1]], perm[I1[t + 2]]);
  // eyes: spherical island per eye (paint draws iris / pupil from the 3D direction)
  mb.part('eye', eyePaint(LM), { group: 'head', data: { kind: 'eye' } });
  for (const s of [0, 1]) {
    const c = eyes[s];
    const tris = eyeTris0.filter((t) => (P[I0[t] * 3 + 2] < 0 ? 0 : 1) === s);
    const isl = mb._beginIsland();
    const vset = new Set(); for (const t of tris) { vset.add(I0[t]); vset.add(I0[t + 1]); vset.add(I0[t + 2]); }
    for (const i of vset) {
      const d = pv(i).sub(c);
      perm[i] = pushVert(i, pv(i), d.clone().normalize(), Math.atan2(d.z, d.x) * eyeR * 2 + 4, Math.asin(Math.max(-1, Math.min(1, d.y / (d.length() || 1)))) * eyeR * 2 + 4, skinOf(i));
      bodyOrder.push(i);
    }
    for (const t of tris) mb.idx.push(perm[I0[t]], perm[I0[t + 1]], perm[I0[t + 2]]);
    mb._endIsland(isl);
  }
  for (const t of eyeTris1) if (perm[I1[t]] >= 0) idx1.push(perm[I1[t]], perm[I1[t + 1]], perm[I1[t + 2]]);
  const nBody = mb.pos.length / 3;

  // ---- garment shells ---------------------------------------------------------------------------
  const shellVerts = [];   // [mbIndex, bodyIndex, off] for the torso surface map
  function shell(name, paint, sel, off, o = {}) {
    const tri0 = bodyTris0.filter((t) => sel(I0[t]) && sel(I0[t + 1]) && sel(I0[t + 2]));
    const tri1 = bodyTris1.filter((t) => sel(I1[t]) && sel(I1[t + 1]) && sel(I1[t + 2]));
    const sub = o.sub || (() => ['', o.group || 'core', o.data || {}]);
    const bySub = new Map();
    const subOfTri = (I, t) => { const k = [I[t], I[t + 1], I[t + 2]].map((i) => sub(i)[0]); return k[1] === k[2] ? k[1] : k[0]; };
    for (const t of tri0) { const k = subOfTri(I0, t); if (!bySub.has(k)) bySub.set(k, []); bySub.get(k).push(t); }
    const anyMap = new Map();
    const subMaps = new Map();
    const boundary = [];
    // cloth volume: offset along the normal, then Taubin-smooth the shell (welded by position) so
    // anatomy (pecs, crotch, kneecaps) melts into fabric, never sinking below `minK * offset`
    const pk = (i) => `${Math.round(P[i * 3] * 200)},${Math.round(P[i * 3 + 1] * 200)},${Math.round(P[i * 3 + 2] * 200)}`;
    const offOf = (i) => (typeof off === 'function' ? off(i) : off);
    const KP = new Map();   // key -> { p, b (body point), n, d, nb:Set }
    const addK = (i) => { const k = pk(i); let e = KP.get(k); if (!e) { const n = V(N[i * 3], N[i * 3 + 1], N[i * 3 + 2]); const d = offOf(i); e = { b: pv(i), n, d, p: pv(i).addScaledVector(n, d), nb: new Set() }; KP.set(k, e); } return k; };
    for (const [I, list] of [[I0, tri0], [I1, tri1]]) for (const t of list) {
      const ks = [addK(I[t]), addK(I[t + 1]), addK(I[t + 2])];
      if (I === I0) for (let e = 0; e < 3; e++) { KP.get(ks[e]).nb.add(ks[(e + 1) % 3]); KP.get(ks[(e + 1) % 3]).nb.add(ks[e]); }
    }
    const iters = o.smooth ?? 6, minK = o.minK ?? 0.55;
    if (iters) {
      const tmp = new THREE.Vector3();
      for (let it = 0; it < iters * 2; it++) {
        const lam = it % 2 ? -0.53 : 0.5;
        const next = new Map();
        for (const [k, e] of KP) {
          if (!e.nb.size) continue;
          tmp.set(0, 0, 0); for (const q of e.nb) tmp.add(KP.get(q).p);
          tmp.multiplyScalar(1 / e.nb.size).sub(e.p);
          next.set(k, e.p.clone().addScaledVector(tmp, lam));
        }
        for (const [k, p2] of next) KP.get(k).p.copy(p2);
      }
      // extra relaxation where cloth bridges anatomy (crotch web between the legs)
      if (o.boost) {
        const boosted = [...KP.entries()].filter(([, e]) => o.boost(e.b)).map(([k]) => k);
        for (let it = 0; it < 30; it++) for (const k of boosted) {
          const e = KP.get(k); if (!e.nb.size) continue;
          tmp.set(0, 0, 0); for (const q of e.nb) tmp.add(KP.get(q).p);
          e.p.lerp(tmp.multiplyScalar(1 / e.nb.size), 0.6);
        }
      }
      for (const e of KP.values()) { const d = e.p.clone().sub(e.b).dot(e.n); if (d < e.d * minK) e.p.addScaledVector(e.n, e.d * minK - d); }
    }
    const shellPos = (i) => KP.get(pk(i))?.p ?? pv(i).addScaledVector(V(N[i * 3], N[i * 3 + 1], N[i * 3 + 2]), offOf(i));
    for (const [k, tris] of bySub) {
      const [, group, data] = sub(I0[tris[0]]);
      mb.part(name + (k ? '_' + k : ''), paint, { group, data: { ...data } });
      const map = new Map();
      subMaps.set(k, map);
      for (const ch of charts(tris, I0)) {
        const isl = mb._beginIsland();
        const local = new Map();
        const vid = (i) => {
          if (local.has(i)) return local.get(i);
          const n = V(N[i * 3], N[i * 3 + 1], N[i * 3 + 2]);
          const id = pushVert(i, shellPos(i), n, UV[i * 2] * UVS, UV[i * 2 + 1] * UVS, o.skin ? o.skin(i) : skinOf(i));
          local.set(i, id); map.set(i, id); anyMap.set(i, id);
          if (o.torsoMap && o.torsoMap(i)) shellVerts.push(id);
          return id;
        };
        for (const t of ch) mb.idx.push(vid(I0[t]), vid(I0[t + 1]), vid(I0[t + 2]));
        mb._endIsland(isl);
      }
    }
    for (const t of tri1) {
      const k = subOfTri(I1, t), m = subMaps.get(k);
      const ids = [I1[t], I1[t + 1], I1[t + 2]].map((i) => m?.get(i) ?? anyMap.get(i));
      if (ids.every((x) => x !== undefined)) idx1.push(...ids);
    }
    // hem: boundary edges (welded by position) get a lip down to the body -> visible thickness
    if (o.hem !== false) {
      const ecount = new Map();
      for (const t of tri0) for (let e = 0; e < 3; e++) {
        const a = I0[t + e], b = I0[t + (e + 1) % 3];
        const ka = pk(a), kb = pk(b), kk = ka < kb ? ka + '|' + kb : kb + '|' + ka;
        const r = ecount.get(kk); if (r) r.n++; else ecount.set(kk, { n: 1, a, b });
      }
      for (const r of ecount.values()) if (r.n === 1) boundary.push([r.a, r.b]);
      if (boundary.length) {
        // the turned edge sits in shadow: darker than the face of the cloth
        const hemPaint = (ctx) => { paint(ctx); ctx.r *= 0.62; ctx.g *= 0.6; ctx.b *= 0.6; };
        mb.part(name + '_hem', hemPaint, { group: o.group || 'core', data: { ...(o.data || {}), kind: 'hem' } });
        const isl = mb._beginIsland();
        let u = 0;
        for (const [a, b] of boundary) {
          const ids = [];
          for (const i of [a, b]) {
            const n = V(N[i * 3], N[i * 3 + 1], N[i * 3 + 2]);
            const d = offOf(i);
            const sk = o.skin ? o.skin(i) : skinOf(i);
            ids.push(pushVert(i, shellPos(i), n, u, 0, sk), pushVert(i, pv(i).addScaledVector(n, Math.min(0.06, d * 0.2)), n, u, d * 1.2 + 0.2, sk));
            u += 0.3;
          }
          // a0 a0in b0 b0in -> two triangles (both windings: the lip is seen from both sides)
          const [a0, a1, b0, b1] = ids;
          mb.idx.push(a0, b0, a1, b0, b1, a1, a0, a1, b0, b0, a1, b1);
          idx1.push(a0, b0, a1, b0, b1, a1, a0, a1, b0, b0, a1, b1);
        }
        mb._endIsland(isl);
      }
    }
  }
  // geometry added straight to the builder (not a body shell) goes into both LODs
  const direct = (fn) => { const a = mb.idx.length; fn(); for (let k = a; k < mb.idx.length; k++) idx1.push(mb.idx[k]); };
  const armSub = (prefix, kind) => (i) => {
    if (w(i, UA) + w(i, FA) > w(i, TORSO)) { const sd = armSide(i) < 0 ? 'L' : 'R'; return ['sleeve' + sd, 'arm' + sd, { kind: 'sleeveH', side: sd }]; }
    return ['torso', 'core', { kind: 'torso' }];
  };
  // trousers: fuller through the thigh, a bridged crotch (no anatomy), tapering to the boot
  const pantsOff = (i) => {
    const y = yOf(i), z = Math.abs(P[i * 3 + 2]);
    const thigh = sstep(18, 30, y) * (T_ ? 0.3 : 0.32);
    return G.offPants + thigh;
  };
  const legSub = (i) => { const sd = P[i * 3 + 2] < 0 ? 'L' : 'R'; return [w(i, [BONE.pelvis]) > 0.5 ? 'hips' : 'leg' + sd, 'leg' + sd, { kind: 'leg', side: sd }]; };
  const isTorsoV = (i) => w(i, TORSO) > 0.6;

  if (T_) {
    // long tunic (worn over the trousers), baggy sleeves; the classic skirt hangs below it
    shell('shirt', sleeveFolds(S.shirt), inShirt, (i) => (w(i, UA) + w(i, FA) > 0.5 ? G.offSleeve + 0.22 * sstep(0.2, 0.7, armT(i, armSide(i))) : G.offTorso), { sub: armSub(), torsoMap: isTorsoV });
    // under the skirt the trousers sit close (they only poked through it when the legs swing)
    shell('leg', S.pants, inPants, (i) => (yOf(i) > 27.5 ? 0.14 + 0.36 * sstep(30.5, 27.5, yOf(i)) : pantsOff(i)), { sub: legSub, smooth: 8 });
    shell('boot', S.boot, inBoot, G.offBoot, { sub: (i) => { const sd = P[i * 3 + 2] < 0 ? 'L' : 'R'; return [sd, 'leg' + sd, { kind: 'boot', side: sd }]; } });
    shell('scarf_wrap', S.scarf, inWrap, (i) => 0.8 + 1.0 * clamp01((yOf(i) - eyeY - 0.5) / 3.2), { group: 'head', data: { kind: 'turban', texScale: 1.25 }, smooth: 8 });
    direct(() => veilLoft(mb, LM, key, P, PART, nv, (i) => isHead(i) || w(i, [BONE.neck]) > 0.4));
    direct(() => turbanBands(mb, LM, key, headProfile(P, PART, nv, isHead, LM.headC), (y) => 0.8 + 1.0 * clamp01((y - eyeY - 0.5) / 3.2)));
  } else {
    shell('shirt', sleeveFolds(S.shirt), inShirt, (i) => (w(i, UA) + w(i, FA) > 0.5 ? G.offSleeve : G.offTorso), { sub: armSub(), torsoMap: isTorsoV });
    shell('leg', S.pants, inPants, pantsOff, { sub: legSub, smooth: 8, boost: (b) => Math.abs(b.z) < 3.4 && b.y > 29.5 && b.y < 37.5 });
    shell('boot', S.boot, inBoot, G.offBoot, { sub: (i) => { const sd = P[i * 3 + 2] < 0 ? 'L' : 'R'; return [sd, 'leg' + sd, { kind: 'boot', side: sd }]; } });
    shell('glove', leather({ color: 0x2a2c2e, rough: 0.62 }), inGlove, 0.1, { sub: (i) => { const sd = armSide(i) < 0 ? 'L' : 'R'; return [sd, 'arm' + sd, { kind: 'glove' }]; } });
    // cap (tog_head1) / helmet (tog_head2): skinned to the toggles so variants pick one
    shell('cap', S.cap, inCap, 0.26, { group: 'head', data: { kind: 'cap' }, skin: () => [[BONE.tog_head1, 1]] });
    shell('helmet', S.helmet, inHelmet, 0.88, { group: 'head', data: { kind: 'helmet' }, skin: () => [[BONE.tog_head2, 1]] });
    direct(() => {
    // cap peak at the front of the cap edge
    mb.part('cap_brim', S.cap, { group: 'head', data: { kind: 'brim' } });
    const front = V(LM.faceX - 0.9, eyeY + 1.35, 0);
    mb.rbox(front.add(V(1.55, 0, 0)), V(1.4, 0.08, 2.7), 0.07, new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, -0.18, 'YXZ')), [[BONE.tog_head1, 1]], { seg: 1, bend: 0.18, mid: 3 });
    // helmet visor peak
    mb.part('helmet_hw', S.polymerDark, { group: 'head' });
    mb.rbox(V(LM.faceX + 0.35, eyeY + 1.05, 0), V(0.9, 0.1, 2.6), 0.08, new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, -0.28, 'YXZ')), [[BONE.tog_head2, 1]], { seg: 1, bend: 0.2, mid: 3 });
    });
  }

  // ---- accessories (classic gear) against the human torso --------------------------------------
  const torsoSurf = humanTorsoSurf(mb, shellVerts);
  const g0 = mb.idx.length;
  S.gear(mb, LOD_RES[0], gearHelpers({ torsoSurf, noHead: true, noCargo: true }));
  for (let k = g0; k < mb.idx.length; k++) idx1.push(mb.idx[k]);
  return { mb, idx1, nBody, bodyOrder, landmarks: LM };
}

/**
 * Face veil hung from the nose bridge: a loft of rings round the head axis whose radius is the
 * widest head/neck point at or above each height (+ slack), so it drapes from nose and chin
 * like cloth instead of following the lips; deeper folds as it sags onto the neck.
 */
function veilLoft(mb, LM, key, P, PART, nv, isHN) {
  const S = STYLE[key];
  const c = LM.headC, NA = 40;
  const Y0 = 56.8, Y1 = LM.noseY + 0.55, NY = 9;
  const prof = (y0, y1) => {
    const r = new Float32Array(NA);
    for (let i = 0; i < nv; i++) {
      if (PART[i] || !isHN(i)) continue;
      const y = P[i * 3 + 1]; if (y < y0 || y > y1) continue;
      const x = P[i * 3] - c.x, z = P[i * 3 + 2];
      const a = Math.atan2(-z, x), k = ((Math.round((a / (Math.PI * 2)) * NA) % NA) + NA) % NA;
      r[k] = Math.max(r[k], Math.hypot(x, z));
    }
    for (let pass = 0; pass < 4; pass++) for (let k = 0; k < NA; k++) if (!r[k]) r[k] = Math.max(r[(k + 1) % NA], r[(k + NA - 1) % NA]);
    // smooth round the ring
    const o = new Float32Array(NA);
    for (let k = 0; k < NA; k++) o[k] = (r[(k + NA - 1) % NA] + 2 * r[k] + r[(k + 1) % NA]) / 4;
    return o;
  };
  const skin = (p) => { const t = clamp01((LM.chinY - 0.5 - p.y) / 3); return [[BONE.head, 1 - t], [BONE.neck, t * 0.6], [BONE.chest, t * 0.4]]; };
  mb.part('scarf_veil', S.scarf, { group: 'head', data: { kind: 'veil', texScale: 1.25 } });
  const rings = [];
  for (let j = 0; j <= NY; j++) {
    const y = Y1 - (Y1 - Y0) * (j / NY);
    const r = prof(y - 0.4, Math.min(Y1 + 0.2, y + 2.4));
    const sag = clamp01((LM.chinY - y) / 2.5);
    rings.push({ y, r, sag });
  }
  mb.surface(NA, NY, (i, j, out) => {
    const R = rings[j], a = (i / NA) * Math.PI * 2;
    const k = i % NA;
    const front = Math.max(0, Math.cos(a));
    const fold = Math.abs(Math.sin(a * 7 + j * 0.6)) ** 0.6 * 0.18 * (0.3 + R.sag);
    const rr = R.r[k] + 0.32 + 0.45 * R.sag * front + fold;
    out.set(c.x + Math.cos(a) * rr, R.y - 0.25 * R.sag * front, -Math.sin(a) * rr);
  }, skin, { wrap: true });
}

/** Wound bands, knot and tail over the human head wrap (shaped round the measured skull). */
/** Head radius (from the skull axis) by height and angle, from the bare head vertices. */
function headProfile(P, PART, nv, isHead, c) {
  const NA = 36, Y0 = 56, DY = 0.4, NY = 36, R = new Float32Array(NY * NA);
  for (let i = 0; i < nv; i++) {
    if (PART[i] || !isHead(i)) continue;
    const j = Math.round((P[i * 3 + 1] - Y0) / DY); if (j < 0 || j >= NY) continue;
    const x = P[i * 3] - c.x, z = P[i * 3 + 2];
    const k = ((Math.round((Math.atan2(-z, x) / (Math.PI * 2)) * NA) % NA) + NA) % NA;
    R[j * NA + k] = Math.max(R[j * NA + k], Math.hypot(x, z));
  }
  for (let pass = 0; pass < 8; pass++) for (let j = 0; j < NY; j++) for (let k = 0; k < NA; k++) {
    if (R[j * NA + k]) continue;
    const n = [R[j * NA + (k + 1) % NA], R[j * NA + (k + NA - 1) % NA], j > 0 ? R[(j - 1) * NA + k] : 0, j < NY - 1 ? R[(j + 1) * NA + k] : 0].filter((v) => v > 0);
    if (n.length) R[j * NA + k] = n.reduce((a, b) => a + b, 0) / n.length;
  }
  return (y, a) => {
    const j = Math.max(0, Math.min(NY - 1, Math.round((y - Y0) / DY)));
    const k = ((Math.round((a / (Math.PI * 2)) * NA) % NA) + NA) % NA;
    return R[j * NA + k] || 3.5;
  };
}

function turbanBands(mb, LM, key, rad, wrapOff) {
  const S = STYLE[key];
  const hs = [[BONE.head, 1]];
  const c = LM.headC, top = LM.topY;
  mb.part('scarf_band', S.scarf, { group: 'head', data: { kind: 'turban', texScale: 1.25 } });
  // wound turns lying ON the wrap: radius = skull + wrap thickness + half the band
  const ring = (yF, yB, r0, span = 2.6) => {
    const pts = [];
    for (let i = 0; i <= 26; i++) {
      const a = -span + (i / 26) * span * 2;     // front arc, ends tucked at the back
      const t = sstep(0.4, 2.2, Math.abs(a));
      const y = yF + (yB - yF) * t + 0.2 * Math.sin(a * 2.2 + yB);
      const r = rad(y, a) + wrapOff(y) * 0.8 + r0 * 0.6 + 0.08 * Math.sin(a * 5.3 + yF);
      pts.push(V(c.x + Math.cos(a) * r, y, -Math.sin(a) * r));
    }
    mb.tube(pts, (t) => r0 * Math.sqrt(Math.max(0.08, 1 - (2 * t - 1) ** 8)), 6, hs, { smooth: 2 });
  };
  ring(LM.eyeY + 1.05, LM.eyeY - 0.7, 0.4);
  ring(LM.eyeY + 2.0, LM.eyeY + 0.7, 0.36);
  ring(top - 0.6, LM.eyeY + 1.9, 0.32, 2.2);
  // knot at the back and a tail falling to the left shoulder blade
  const kn = V(c.x - 4.3, LM.eyeY + 0.2, -1.5);
  mb.ellipsoid(kn, V(1.0, 1.05, 1.1), null, 10, 6, hs, {});
  const tailSkin = (p) => { const t = clamp01((LM.eyeY - 0.5 - p.y) / 6); return [[BONE.head, 1 - t], [BONE.chest, t]]; };
  mb.tube([kn.clone().add(V(-0.3, -0.5, 0)), V(kn.x - 0.7, kn.y - 3.0, -2.2), V(kn.x - 0.9, kn.y - 6.5, -3.0), V(kn.x - 0.7, kn.y - 10, -3.3)], 0, 4, tailSkin, { rect: [0.16, 1.3], n: 6, smooth: 3, up: V(1, 0, 0) });
}

/** Torso surface lookup (height, angle) from the shirt shell: classic gear sits on it. */
function humanTorsoSurf(mb, ids) {
  const Y0 = 34, Y1 = 61, DY = 0.5, NA = 48, ny = Math.round((Y1 - Y0) / DY) + 1;
  const R = new Float32Array(ny * NA);
  for (const id of ids) {
    const x = mb.pos[id * 3], y = mb.pos[id * 3 + 1], z = mb.pos[id * 3 + 2];
    const j = Math.round((y - Y0) / DY); if (j < 0 || j >= ny) continue;
    const a = Math.atan2(-z, x); const k = ((Math.round((a / (Math.PI * 2)) * NA) % NA) + NA) % NA;
    const r = Math.hypot(x, z); if (r > R[j * NA + k]) R[j * NA + k] = r;
  }
  // fill holes: along the angle, then along height
  for (let pass = 0; pass < 6; pass++) for (let j = 0; j < ny; j++) for (let k = 0; k < NA; k++) {
    if (R[j * NA + k] > 0) continue;
    let s = 0, c = 0;
    for (const [dj, dk] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) { const jj = j + dj; if (jj < 0 || jj >= ny) continue; const v = R[jj * NA + (k + dk + NA) % NA]; if (v > 0) { s += v; c++; } }
    if (c) R[j * NA + k] = s / c;
  }
  for (let i = 0; i < R.length; i++) if (!R[i]) R[i] = 5;
  return (y, th, off = 0) => {
    const fj = Math.min(ny - 1.001, Math.max(0, (y - Y0) / DY)), j = Math.floor(fj), tj = fj - j;
    const fa = (((th / (Math.PI * 2)) * NA) % NA + NA) % NA, k = Math.floor(fa), tk = fa - k;
    const at = (jj, kk) => R[jj * NA + (kk % NA)];
    const r = (at(j, k) * (1 - tk) + at(j, k + 1) * tk) * (1 - tj) + (at(j + 1, k) * (1 - tk) + at(j + 1, k + 1) * tk) * tj;
    const n = V(Math.cos(th), 0, -Math.sin(th));
    return { p: V(Math.cos(th) * r, y, -Math.sin(th) * r).addScaledVector(n, off), n };
  };
}

/** Sleeve paint: the base cloth plus folds bunched at the elbow (by distance to the joint). */
function sleeveFolds(base) {
  return (ctx) => {
    base(ctx);
    if (ctx.part.data.kind !== 'sleeveH') return;
    const A = ctx.part.data.side === 'L' ? ARM_L : ARM_R;
    const d = Math.hypot(ctx.x - A.el.x, ctx.y - A.el.y, ctx.z - A.el.z);
    folds(ctx, d - 1.2, 2.6, 0.07, 1.2, ctx.part.data.side === 'L' ? 3.1 : 5.7);
    const dw = Math.hypot(ctx.x - A.wr.x, ctx.y - A.wr.y, ctx.z - A.wr.z);
    folds(ctx, dw - 2.2, 2.0, 0.05, 1.5, 8.3);
  };
}

// ---- skin ------------------------------------------------------------------------------------
const C_BROW = hex(0x221812), C_HAIR = hex(0x1d1612), C_LIP = hex(0x7a4b40), C_BEARD = hex(0x2a1f18);
/** Skin paint for the MakeHuman body: tone variation, facial colour zones, brows, cropped hair,
 *  stubble (heavier for Raiders), knuckle redness. ctx.sss = 1 so the material's wrap shading
 *  treats it as skin. */
function humanSkinPaint(team, LM) {
  const base = hex(team === 'T' ? 0x8f6b55 : 0x9a7a68);
  const stub = team === 'T' ? 0.75 : 0.32;
  const { eyes, eyeY, mouthY, noseY, chinY, headC } = LM;
  const G = (v, c, s) => Math.exp(-(((v - c) / s) ** 2));
  return (ctx) => {
    set3(ctx, base);
    const n = fbm(ctx.x * 1.3, ctx.y * 1.3, ctx.z * 1.3, 3);
    ctx.r *= 1 + n * 0.06; ctx.g *= 1 + n * 0.08; ctx.b *= 1 + n * 0.09;
    ctx.rough = 0.5 + n * 0.06; ctx.sss = 1; ctx.metal = 0;
    ctx.h += vnoise(ctx.x * 16, ctx.y * 16, ctx.z * 16) * 0.003 + vnoise(ctx.x * 34, ctx.y * 34, ctx.z * 34) * 0.0015;
    const onHead = ctx.y > chinY - 1.4;
    if (onHead) {
      const a = Math.atan2(-ctx.z, ctx.x - headC.x), aa = Math.abs(a);
      // warmth on cheeks, nose and ears; cooler under the eyes
      const flush = G(aa, 0.62, 0.3) * G(ctx.y, noseY + 0.3, 0.8) + 0.8 * G(a, 0, 0.14) * G(ctx.y, noseY, 0.55) + 0.7 * G(aa, 1.55, 0.18) * G(ctx.y, eyeY - 0.2, 0.9);
      ctx.r *= 1 + flush * 0.06; ctx.g *= 1 - flush * 0.02; ctx.b *= 1 - flush * 0.035;
      // eye sockets / lids darker, brows
      for (const e of eyes) {
        const dz = ctx.z - e.z, dy = ctx.y - e.y, dx = ctx.x - e.x;
        const r = Math.hypot(dz, dy);
        if (dx > -1.2 && r < 1.1) { const k = 1 - 0.22 * (1 - r / 1.1); ctx.r *= k; ctx.g *= k * 0.98; ctx.b *= k * 0.98; }
        const side = Math.sign(e.z) || 1, lat = (ctx.z - e.z) * side;      // + toward the temple
        const by = dy - (0.62 + 0.08 * lat - 0.12 * lat * lat);
        if (dx > -1.0 && lat > -0.75 && lat < 0.8 && Math.abs(by) < 0.13 * (1.1 - 0.4 * (lat + 0.75) / 1.55)) {
          const hairs = 0.65 + 0.35 * Math.sin((lat * 2.2 + by * 5) * 34);
          mix3(ctx, C_BROW, 0.92 * hairs); ctx.rough = 0.85; ctx.sss = 0.3; ctx.h += 0.006;
        }
      }
      // lips
      if (aa < 0.45) {
        const lat = Math.abs(ctx.z), my = ctx.y - mouthY, wdt = 0.95;
        if (lat < wdt && Math.abs(my) < 0.3 * (1 - (lat / wdt) ** 2) + 0.02) { mix3(ctx, C_LIP, 0.55 * (1 - (lat / wdt) ** 2)); ctx.rough = 0.42; }
        if (Math.abs(my) < 0.025 && lat < wdt * 0.8) { ctx.r *= 0.55; ctx.g *= 0.5; ctx.b *= 0.5; }
      }
      // stubble: jaw, chin, upper lip; cheeks above the jaw line fade out
      const jaw = sstep(noseY - 0.1, noseY - 0.6, ctx.y) * sstep(1.9, 1.35, aa) * sstep(chinY - 1.4, chinY - 0.6, ctx.y);
      const lipMask = aa < 0.45 && Math.abs(ctx.y - mouthY) < 0.18 ? 0.25 : 1;
      if (jaw > 0 && stub > 0) {
        const sp = vnoise(ctx.x * 24, ctx.y * 24, ctx.z * 24) * 0.5 + 0.5;
        mix3(ctx, C_BEARD, clamp01(jaw * stub * lipMask * (0.45 + sp * 0.55)));
        ctx.rough += jaw * 0.12;
      }
      // cropped hair over the scalp (hidden under most head gear)
      const hl = eyeY + 1.55 - 1.4 * sstep(0.9, 1.7, aa) + 0.4 * sstep(2.3, 2.9, aa);
      if (ctx.y > hl && !(aa < 1.75 && aa > 1.35 && ctx.y < eyeY + 0.6)) {
        const t = sstep(0, 0.35, ctx.y - hl);
        mix3(ctx, C_HAIR, 0.4 + 0.55 * t);
        const strand = 0.8 + 0.2 * vnoise(ctx.x * 9, ctx.y * 28, ctx.z * 9);
        ctx.r *= strand; ctx.g *= strand; ctx.b *= strand;
        ctx.rough = 0.75; ctx.sss *= 1 - 0.8 * t; ctx.h += vnoise(ctx.x * 14, ctx.y * 40, ctx.z * 14) * 0.006 * t;
      }
    }
    // hands: redder knuckles + darker creases come from the cavity term
    for (const A of [ARM_L, ARM_R]) {
      const d = Math.hypot(ctx.x - A.wr.x, ctx.y - A.wr.y, ctx.z - A.wr.z);
      if (d < 4.6) { const k = sstep(4.6, 2.0, d); ctx.r *= 1 + 0.06 * k; ctx.g *= 1 - 0.02 * k; ctx.b *= 1 - 0.03 * k; }
    }
  };
}

const C_SCLERA = [0.84, 0.81, 0.76], C_IRIS = hex(0x3b2a1c), C_PUPIL = [0.02, 0.02, 0.02];
function eyePaint(LM) {
  return (ctx) => {
    const e = ctx.z < 0 ? LM.eyes[0] : LM.eyes[1];
    const d = V(ctx.x - e.x, ctx.y - e.y, ctx.z - e.z).normalize();
    const ang = Math.acos(Math.max(-1, Math.min(1, d.x)));    // from straight ahead
    set3(ctx, C_SCLERA); ctx.rough = 0.06; ctx.sss = 0.2;
    const edge = sstep(0.75, 1.3, ang); ctx.r *= 1 - 0.25 * edge; ctx.g *= 1 - 0.3 * edge; ctx.b *= 1 - 0.3 * edge;
    if (ang < 0.46) {
      set3(ctx, C_IRIS);
      const fib = 0.85 + 0.15 * Math.sin(Math.atan2(d.y, d.z) * 23);
      const k = fib * (ang > 0.38 ? 0.6 : 1); ctx.r *= k; ctx.g *= k; ctx.b *= k;
      if (ang < 0.2) set3(ctx, C_PUPIL);
    }
    if (Math.abs(ang - 0.18) < 0.05 && d.y > 0.05 && d.z * (e.z < 0 ? 1 : -1) > 0) set3(ctx, [1, 0.98, 0.95]);
  };
}

void cloth; void stitch;
