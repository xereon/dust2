// MakeHuman-based anatomical body (CC0, baked offline by tools/mhbake.mjs) on our skeleton.
// Optional path selected by cl_charmodel = "human"; the procedural agents stay the default and
// the fallback. Loading is async and never throws: on any failure `humanReady()` resolves null.
import * as THREE from 'three';

let assets = null, loading = null;

const ARR = { Float32Array, Uint8Array, Uint16Array, Uint32Array };

/** Starts (once) and returns the load: resolves to the asset bundle or null on failure. */
export function humanReady() {
  if (loading) return loading;
  loading = (async () => {
    try {
      if (typeof fetch === 'undefined') return null;
      const base = new URL('../../../assets/models/char/', import.meta.url);
      const [hj, bin] = await Promise.all([
        fetch(new URL('human.json', base)).then((r) => (r.ok ? r.json() : Promise.reject(new Error(`human.json ${r.status}`)))),
        fetch(new URL('human.bin', base)).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(`human.bin ${r.status}`)))),
      ]);
      assets = parseHuman(hj, bin);
      return assets;
    } catch (err) {
      console.warn('[human] body assets unavailable, using classic agents:', err?.message || err);
      return null;
    }
  })();
  return loading;
}

/** Use already-loaded asset data (node tools / tests: no fetch of local files). */
export function injectHumanAssets(hj, bin) {
  assets = parseHuman(hj, bin);
  loading = Promise.resolve(assets);
  return assets;
}

function parseHuman(hj, bin) {
  const view = (name) => { const a = hj.attrs[name]; const T = ARR[a.type]; return new T(bin, a.off, a.len); };
  const shared = {
    uv: new THREE.BufferAttribute(view('uv'), 2),
    skinIndex: new THREE.BufferAttribute(view('skinIndex'), 4),
    skinWeight: new THREE.BufferAttribute(view('skinWeight'), 4, true),
    part: view('part'),
    index: hj.lods.map((_, k) => new THREE.BufferAttribute(view(`index${k}`), 1)),
  };
  const variants = hj.variants.map((name, k) => {
    const pos = new THREE.BufferAttribute(view(`pos${k}`), 3), nrm = new THREE.BufferAttribute(view(`nrm${k}`), 3);
    const geo = shared.index.map((ix) => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', pos); g.setAttribute('normal', nrm); g.setAttribute('uv', shared.uv);
      g.setAttribute('skinIndex', shared.skinIndex); g.setAttribute('skinWeight', shared.skinWeight);
      g.setAttribute('color', bodyColors(pos.array, shared.part, shared.skinIndex.array, shared.skinWeight.array));
      g.setIndex(ix);
      g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 36, 0), 52);
      return g;
    });
    return { name, geo, pos: pos.array, nrm: nrm.array };
  });
  const raw = { uv: shared.uv.array, part: shared.part, si: shared.skinIndex.array, sw: shared.skinWeight.array, index: shared.index.map((a) => a.array) };
  return { header: hj, variants, raw, tris: hj.lods };
}
export const humanAssets = () => assets;

/** Variant list for a team (the bake orders three T faces then three CT faces). */
export function humanVariants(team) {
  if (!assets) return [];
  return assets.variants.filter((v) => v.name.startsWith(team === 'CT' ? 'CT' : 'T'));
}

// Stage-1 check colours: skin, plain dark shorts (decency + to read the pelvis), pale eyes.
// bones whose skin counts as "under the shorts": pelvis (0) and both thighs
const SHORTS_BONES = new Set([0, 14, 18]);
function bodyColors(P, part, SI, SW) {
  const n = part.length, c = new Float32Array(n * 3);
  const skin = new THREE.Color(0xa77b62), shorts = new THREE.Color(0x2b2e33), eye = new THREE.Color(0xd8d2c8);
  for (let i = 0; i < n; i++) {
    const y = P[i * 3 + 1];
    let col = skin, sw = 0;
    for (let k = 0; k < 4; k++) if (SHORTS_BONES.has(SI[i * 4 + k])) sw += SW[i * 4 + k];
    if (part[i] === 1) col = eye;
    else if (y > 27.0 && y < 40.5 && sw > 120) col = shorts;
    c[i * 3] = col.r; c[i * 3 + 1] = col.g; c[i * 3 + 2] = col.b;
  }
  return new THREE.BufferAttribute(c, 3);
}

let mat = null;
export function humanMaterial() {
  if (mat) return mat;
  mat = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.62, metalness: 0, sheen: 0.2, sheenRoughness: 0.5, sheenColor: new THREE.Color(0.6, 0.4, 0.35) });
  mat.name = 'agent_human_body';
  return mat;
}
