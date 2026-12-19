// Weapon model registry: builder + viewmodel placement + animation family per weapon key.
import * as THREE from 'three';
import { ModelBuilder } from './geo.js';
import { buildOryx, buildIbex, buildAddax, buildMouflon, buildBoar, buildHyena, buildJackal } from './atlas.js';
import { buildAR7, buildAR7S, buildSR8, buildCR3, buildAR9, buildPDW6, buildSM4, buildPDW2 } from './kestrel.js';
import { buildLevante, buildMaestrale, buildGrecale, buildLibeccio } from './ferro.js';
import { buildS3, buildS8, buildL9, buildR12 } from './ondra.js';
import { buildPresetSidearm, buildTramontana } from './sidearm.js';
import { buildKnife, buildGrenade, buildC4, buildDefuseKit } from './equipment.js';
import { vmStyle, matStyle } from './style.js';

// pos: gun-space origin in camera space before cvar offsets (viewmodel_offset is added on top).
// rot: extra [pitch, yaw, roll] deg. kick: [back in, up deg] per shot. Builders: see the line
// files (atlas = Raider workshop, kestrel = Warden issue, ferro / ondra = sold to both sides).
const PISTOL = { family: 'pistol', pos: [3.0, -0.4, -14.8], rot: [2, 5, -13], handScale: 0.8, elbowL: [-6, -5, 8], elbowR: [6, -5, 8] };
const sidearm = (key) => (b) => buildPresetSidearm(b, key);
export const VM_CFG = {
  ak47: { build: buildOryx, family: 'rifle', pos: [4.4, -2.6, -11.8], rot: [0, 2.5, -5], kick: [1.3, 2.6], team: 'T' },
  m4a4: { build: buildAR7, family: 'rifle', pos: [4.4, -2.9, -13.4], rot: [0, 2.5, -5], kick: [1.1, 2.2], team: 'CT' },
  m4a1s: { build: buildAR7S, family: 'rifle', pos: [4.4, -2.9, -13.4], rot: [0, 2.5, -5], kick: [0.9, 1.8], team: 'CT' },
  deagle: { build: buildTramontana, ...PISTOL, kick: [1.6, 13], team: 'CT' },
  glock: { build: sidearm('glock'), ...PISTOL, kick: [0.9, 6], team: 'T' },
  usp: { build: sidearm('usp'), ...PISTOL, kick: [0.8, 5], team: 'CT' },
  p250: { build: sidearm('p250'), ...PISTOL, kick: [1.0, 7], team: 'CT' },
  cz75: { build: sidearm('cz75'), ...PISTOL, kick: [0.9, 6], team: 'CT' },
  fiveseven: { build: sidearm('fiveseven'), ...PISTOL, kick: [0.9, 6], team: 'CT' },
  dualberettas: { build: sidearm('dualberettas'), ...PISTOL, kick: [0.9, 6], team: 'T', dual: true },
  tec9: { build: buildJackal, ...PISTOL, kick: [0.8, 5], team: 'T' },
  zeus: { build: sidearm('zeus'), ...PISTOL, kick: [0.6, 4], team: 'CT' },
  taser: { build: sidearm('zeus'), ...PISTOL, kick: [0.6, 4], team: 'CT' },
  knife_ct: { build: (b) => buildKnife(b, 'ct'), family: 'knife', pos: [0.2, -0.9, -13.0], rot: [24, 55, -8], handScale: 0.85, elbowR: [6.5, -6.5, 5], team: 'CT' },
  knife: { build: (b) => buildKnife(b, 'ct'), family: 'knife', pos: [0.2, -0.9, -13.0], rot: [24, 55, -8], handScale: 0.85, elbowR: [6.5, -6.5, 5], team: 'CT' },
  knife_t: { build: (b) => buildKnife(b, 't'), family: 'knife', pos: [0.2, -0.9, -13.0], rot: [24, 55, -8], handScale: 0.85, elbowR: [6.5, -6.5, 5], team: 'T' },
  hegrenade: { build: buildGrenade, family: 'grenade', pos: [2.6, -2.2, -11.0], rot: [8, 10, 0] },
  flashbang: { build: buildGrenade, family: 'grenade', pos: [2.6, -2.2, -11.0], rot: [8, 10, 0] },
  smokegrenade: { build: buildGrenade, family: 'grenade', pos: [2.6, -2.2, -11.0], rot: [8, 10, 0] },
  incgrenade: { build: buildGrenade, family: 'grenade', pos: [2.6, -2.2, -11.0], rot: [8, 10, 0] },
  molotov: { build: buildGrenade, family: 'grenade', pos: [2.6, -3.4, -11.0], rot: [8, 10, -8] },
  decoy: { build: buildGrenade, family: 'grenade', pos: [2.6, -2.2, -11.0], rot: [8, 10, 0] },
  c4: { build: buildC4, family: 'c4', pos: [-1.8, -3.2, -12.5], rot: [40, 0, 0] },
  defusekit: { build: buildDefuseKit, family: 'c4', pos: [0.5, -6.0, -13.0], rot: [28, 0, 0] },
  mp9: { build: buildSM4, family: 'smg', pos: [4.2, -3.0, -11.5], rot: [0, 2.5, -4], kick: [0.8, 1.6], team: 'CT' },
  mp7: { build: buildPDW2, family: 'smg', pos: [4.2, -3.0, -11.5], rot: [0, 2.5, -4], kick: [0.75, 1.5], team: 'CT' },
  mac10: { build: buildHyena, family: 'smg', pos: [4.0, -2.4, -12.0], rot: [0, 2.5, -4], kick: [0.8, 1.8], team: 'T' },
  mp5sd: { build: buildS3, family: 'smg', pos: [4.3, -2.8, -12.0], rot: [0, 2.5, -4], kick: [0.7, 1.4], team: 'CT' },
  ump45: { build: buildS8, family: 'smg', pos: [4.3, -2.6, -12.0], rot: [0, 2.5, -4], kick: [0.9, 1.9], team: 'CT' },
  p90: { build: buildPDW6, family: 'smg', pos: [4.0, -1.6, -12.0], rot: [0, 2.5, -4], kick: [0.7, 1.3], team: 'CT' },
  nova: { build: buildLevante, family: 'shotgun', pos: [4.4, -2.4, -11.0], rot: [0, 2.5, -4], kick: [2.4, 6], team: 'CT' },
  xm1014: { build: buildMaestrale, family: 'shotgun', pos: [4.4, -2.6, -12.0], rot: [0, 2.5, -4], kick: [2.0, 5], team: 'CT' },
  mag7: { build: buildGrecale, family: 'shotgun', pos: [4.3, -2.7, -12.0], rot: [0, 2.5, -4], kick: [2.2, 5.5], team: 'CT' },
  negev: { build: buildBoar, family: 'lmg', pos: [4.6, -3.0, -12.5], rot: [0, 2.5, -4], kick: [1.0, 1.6], team: 'T' },
  m249: { build: buildL9, family: 'lmg', pos: [4.6, -3.0, -12.5], rot: [0, 2.5, -4], kick: [1.1, 1.8], team: 'CT' },
  galil: { build: buildIbex, family: 'rifle', pos: [4.4, -2.6, -11.8], rot: [0, 2.5, -5], kick: [1.1, 2.2], team: 'T' },
  famas: { build: buildCR3, family: 'rifle', pos: [4.2, -2.2, -8.5], rot: [0, 2.5, -4], kick: [1.0, 2.0], team: 'CT' },
  aug: { build: buildAR9, family: 'rifle', pos: [4.2, -2.4, -7.5], rot: [0, 2.5, -4], kick: [1.0, 2.0], team: 'CT' },
  sg553: { build: buildAddax, family: 'rifle', pos: [4.3, -2.3, -12.5], rot: [0, 2.5, -5], kick: [1.1, 2.2], team: 'T' },
  awp: { build: buildR12, family: 'sniper', pos: [4.4, -1.8, -13.4], rot: [0, 2, -4], kick: [2.4, 6], team: 'CT' },
  ssg08: { build: buildLibeccio, family: 'sniper', pos: [4.2, -2.6, -12.2], rot: [0, 2, -4], kick: [1.8, 4.5], team: 'CT' },
  g3sg1: { build: buildMouflon, family: 'sniper', pos: [4.4, -3.3, -13.0], rot: [0, 2.5, -5], kick: [1.6, 3.5], team: 'T' },
  scar20: { build: buildSR8, family: 'sniper', pos: [4.4, -3.3, -13.0], rot: [0, 2.5, -5], kick: [1.6, 3.5], team: 'CT' },
};

export const FALLBACK = 'ak47';
const ALIAS = { zeus: 'zeus', incendiary: 'incgrenade', smoke: 'smokegrenade', he: 'hegrenade', flash: 'flashbang' };
export const resolveKey = (key) => (VM_CFG[key] ? key : ALIAS[key] || FALLBACK);
export const cfgFor = (key) => VM_CFG[resolveKey(key)];

const worldCache = new Map();

/** Full-detail viewmodel mesh: { root, parts, anchors, cfg, tris }. */
export function buildWeaponModel(key, lod = 0) {
  key = resolveKey(key);
  const base = cfgFor(key);
  const b = new ModelBuilder({ lod });
  const extra = base.build(b, key === 'taser' ? 'zeus' : key) || {};
  const m = b.build();
  return { ...m, cfg: { ...base, ...extra, key } };
}

/**
 * Third-person / dropped model (lower detail, parts baked, shared geometry). Gun space:
 * inches, muzzle toward -Z, +Y up. userData: { muzzle, eject, grip, support } (Vector3).
 */
export function buildWorldModel(key) {
  key = resolveKey(key);
  const ck = `${vmStyle()}/${matStyle()}:${key}`;
  let tpl = worldCache.get(ck);
  if (!tpl) {
    const m = buildWeaponModel(key, 1);
    m.root.updateMatrixWorld(true);
    const byMat = new Map();
    m.root.traverse((o) => {
      if (!o.isMesh) return;
      const g = o.geometry.clone().applyMatrix4(o.matrixWorld);
      const l = byMat.get(o.material) || [];
      l.push(g); byMat.set(o.material, l);
    });
    tpl = { meshes: [], ud: {} };
    for (const [mat, list] of byMat) {
      const g = list.length === 1 ? list[0] : mergeList(list);
      g.computeBoundingSphere();
      tpl.meshes.push([g, mat]);
    }
    const a = m.anchors, h = m.cfg.hands || {};
    tpl.ud = {
      muzzle: a.muzzle?.p.clone() || new THREE.Vector3(0, 0, -20),
      eject: a.eject?.p.clone() || new THREE.Vector3(0.6, 0, -5),
      grip: h.R ? new THREE.Vector3(0, h.R.p[1], h.R.p[2]) : new THREE.Vector3(),
      support: h.L ? new THREE.Vector3(0, h.L.p[1] + 1, h.L.p[2]) : null,
    };
    worldCache.set(ck, tpl);
  }
  const g = new THREE.Group();
  g.name = `wm_${key}`;
  for (const [geo, mat] of tpl.meshes) {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = true; mesh.receiveShadow = true;
    g.add(mesh);
  }
  g.userData = { key, muzzle: tpl.ud.muzzle.clone(), eject: tpl.ud.eject.clone(), grip: tpl.ud.grip.clone(), support: tpl.ud.support?.clone() || null };
  return g;
}

function mergeList(list) {
  // local import to keep this module light at load
  let n = 0;
  for (const g of list) n += g.index ? g.index.count : g.attributes.position.count;
  const geos = list.map((g) => (g.index ? g.toNonIndexed() : g));
  const out = new THREE.BufferGeometry();
  for (const k of ['position', 'normal', 'uv', 'color']) {
    if (!geos[0].attributes[k]) continue;
    const size = geos[0].attributes[k].itemSize;
    const arr = new Float32Array(n * size);
    let o = 0;
    for (const g of geos) { arr.set(g.attributes[k].array, o); o += g.attributes[k].array.length; }
    out.setAttribute(k, new THREE.BufferAttribute(arr, size));
  }
  return out;
}
