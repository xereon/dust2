import { buildWeaponModel, VM_CFG } from '../src/weapons/models/index.js';
const out = {};
for (const k of Object.keys(VM_CFG)) {
  const m = buildWeaponModel(k);
  const a = {}; for (const [n, v] of Object.entries(m.anchors)) a[n] = [v.p.x, v.p.y, v.p.z].map((x) => +x.toFixed(2));
  const parts = {}; for (const [n, o] of Object.entries(m.parts)) parts[n] = [o.userData.pivot.x, o.userData.pivot.y, o.userData.pivot.z].map((x) => +x.toFixed(2));
  const c = { ...m.cfg }; delete c.build;
  out[k] = { tris: m.tris, anchors: a, parts, cfg: c };
}
console.log(JSON.stringify(out));
