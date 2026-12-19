// Viewmodel art style switch (undo path for the round-6 weapon / glove pass).
//   cl_vmstyle "new"     (default) remodelled sidearms + gloves, scanned base layers, modelled edge
//                        wear and normal-map serrations
//   cl_vmstyle "classic" the previous sidearm / glove builders and procedural materials, verbatim
//                        (sidearm_classic.js, arms_classic.js, materials_classic.js)
// Materials also fall back to classic on their own when a scanned texture fails to load.
// Changing the cvar (or a scan failure) emits World 'vmstyle'; the Viewmodel rebuilds on it.
import { World } from '../../core/world.js';
import { defCvar } from '../../core/cvars.js';

defCvar('cl_vmstyle', 'new', -Infinity, Infinity, 'viewmodel art: "new" (default) or "classic" (previous weapons + gloves)');

let scanFailed = false;
const isClassic = (v) => v === 'classic' || v === 0 || v === '0' || v === 'old';

/** Geometry style chosen by the cvar. */
export const vmStyle = () => (isClassic(World.cvar.cl_vmstyle) ? 'classic' : 'new');
/** Material style: classic when the cvar says so or the scanned layers could not be loaded. */
export const matStyle = () => (scanFailed || vmStyle() === 'classic' ? 'classic' : 'new');

export function markScanFailed(what) {
  if (scanFailed) return;
  scanFailed = true;
  console.warn(`[viewmodel] scanned texture failed to load (${what}); using classic weapon materials`);
  World.emit?.('vmstyle', { reason: 'scan', what });
}

if (World.on) World.on('cvar', (e) => { if (e?.name === 'cl_vmstyle') World.emit('vmstyle', { reason: 'cvar' }); });
