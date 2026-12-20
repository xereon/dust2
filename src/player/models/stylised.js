// Stylised soldier set (cl_charmodel = "stylised"): the MakeHuman body reshaped to hero
// proportions (humanagent.js heroReshape), chunkier garments, and flat faction colour blocks
// shaded through a soft toon ramp. No scanned or noise textures: the colour lives in the vertex
// colours, painted per part with a gentle top-light gradient and darker hems.
import * as THREE from 'three';

const C = (h) => { const c = new THREE.Color(h); return [c.r, c.g, c.b]; };

// [regex on part name, colour] (first match wins). Raiders: warm sand + red. Wardens: navy + steel.
const PALETTE = {
  T: [
    [/^body_skin/, 0xc48a62], [/^eye/, 0x2a1d16],
    [/^scarf/, 0xb3312a], [/^sash/, 0xc0352a],
    [/^shirt|^skirt/, 0xe6c58f], [/^leg|^cargo|^hips/, 0xb08758],
    [/^boot|^sole/, 0x5e3a22], [/^kneepad|^kneestrap/, 0x6b4428],
    [/^belt|^harness|^strap|^sheath|^holster$|^sling$|^goggle_strap|^flask/, 0x5b3520],
    [/^rig|^pouch|^hip_pouch|^rig_pouch/, 0x9a7646],
    [/_hw$|^buckle|^metal/, 0xd2aa55], [/./, 0xa88860],
  ],
  CT: [
    [/^body_skin/, 0xc99a7e], [/^eye/, 0x1c1c22],
    [/^shirt|^collar|^epaulette/, 0x24375c], [/^leg|^cargo|^hips/, 0x1d2b47],
    [/^boot|^sole/, 0x16181c], [/^glove/, 0x2c3038],
    [/^cap/, 0x1c2a46], [/^helmet_hw/, 0x343a44], [/^helmet/, 0x8b9aa8],
    [/^plates|^cummerbund|^pc_strap|^mag_pouch|^id_panel|^belt_pouch/, 0x5d6d7e],
    [/^radio|^holster|^sling$|^strap|^belt|^kneestrap/, 0x262a30], [/^kneepad/, 0x3a414b],
    [/_hw$|^buckle|^metal|^glasses/, 0xb7c1cb], [/./, 0x46536a],
  ],
};

/** Per-vertex colours from the part palette, with painted light/shade baked in. */
export function stylisedColors(team, mb, names) {
  const pal = PALETTE[team === 'CT' ? 'CT' : 'T'].map(([re, h]) => [re, C(h)]);
  const n = mb.pos.length / 3, out = new Float32Array(n * 3);
  const cache = new Map();
  for (let i = 0; i < n; i++) {
    const name = names[i] || '';
    let c = cache.get(name);
    if (!c) { c = (pal.find(([re]) => re.test(name)) || pal[pal.length - 1])[1]; cache.set(name, c); }
    const y = mb.pos[i * 3 + 1], ny = mb.nrm[i * 3 + 1];
    // hand-painted feel: lighter toward the head and on up-facing planes, darker hems / soles
    let k = 0.84 + 0.16 * Math.min(1, Math.max(0, y / 64)) + 0.06 * ny;
    if (/_hem$/.test(name)) k *= 0.62;
    out[i * 3] = c[0] * k; out[i * 3 + 1] = c[1] * k; out[i * 3 + 2] = c[2] * k;
  }
  return out;
}

let mat = null;
/** Soft three-band toon ramp (linear filtering softens the steps; nothing to shimmer under TAA). */
export function stylisedMaterial() {
  if (mat) return mat;
  const ramp = new Uint8Array([88, 88, 88, 255, 150, 150, 150, 255, 214, 214, 214, 255, 255, 255, 255, 255]);
  const g = new THREE.DataTexture(ramp, 4, 1);
  g.minFilter = THREE.LinearFilter; g.magFilter = THREE.LinearFilter; g.generateMipmaps = false;
  g.needsUpdate = true;
  mat = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: g });
  mat.name = 'agent_stylised';
  return mat;
}
