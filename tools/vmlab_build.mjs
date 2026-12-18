// Node smoke test: builds every viewmodel + world model, reports tris / anchors / failures.
//   node --import ./tools/three-resolve.mjs tools/vmlab_build.mjs [keys...]
import { buildWeaponModel, buildWorldModel, VM_CFG } from '../src/weapons/models/index.js';
const keys = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(VM_CFG);
let bad = 0;
for (const k of keys) {
  try {
    const t0 = performance.now();
    const m = buildWeaponModel(k);
    const w = buildWorldModel(k);
    const ms = performance.now() - t0;
    const a = m.anchors;
    const miss = ['muzzle', 'pivot'].filter((n) => !a[n]);
    const nan = [];
    m.root.traverse((o) => { if (o.isMesh) { const p = o.geometry.attributes.position.array; for (let i = 0; i < p.length; i += 97) if (!Number.isFinite(p[i])) { nan.push(o.name); break; } } });
    if (miss.length || nan.length || !w.userData.grip) bad++;
    console.log(`${k.padEnd(13)} tris ${String(m.tris).padStart(6)}  ${ms.toFixed(0).padStart(4)}ms  muzzle ${a.muzzle ? a.muzzle.p.z.toFixed(2) : '-'}  parts ${Object.keys(m.parts).join(',')}${miss.length ? '  MISSING ' + miss : ''}${nan.length ? '  NaN ' + nan : ''}`);
  } catch (e) { bad++; console.log(`${k} FAILED ${e.stack}`); }
}
process.exit(bad ? 1 : 0);
