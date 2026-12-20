// Qasr: an original 5v5 objective map for SIROCCO. A sun-bleached hill town at late morning:
// Raiders push up out of a dry riverbed (the Wadi) toward two objectives, Wardens hold from the
// old citadel above. Layout in qasr/layout.js, set dressing in qasr/dress.js, facade detail in
// qasr/decor.js and the far landscape in qasr/skyline.js. MapData per CONTRACT.md §6.
import * as THREE from 'three';
import { Kit } from './kit.js';
import { build as buildLayout, CALLOUTS, Z } from './qasr/layout.js';
import { S, zone } from './qasr/util.js';
import { makePainter, MAT_OPTS } from './qasr/paint.js';
import { World } from '../core/world.js';
import { defCvar } from '../core/cvars.js';

// Undo switches for the round-6 dressing (read when the map is built; also settable from the
// page URL, e.g. ?r_scannedprops=0&map_clutter=0, or buildMap opts for tools):
//   r_scannedprops  1 = scanned CC0 clutter (instanced glTF), 0 = procedural stand-ins
//   map_clutter     1 = street wear decals, scorch marks, stall/balcony clutter, corner sand,
//                       extra cables and laundry, foreground clutter; 0 = none of it
//   map_roofdetail  1 = varied background facades, roof-block tiers/courts, skyline variety,
//                       quoins / eroded corners and broken parapets (render-only massing)
// None of them changes collision: every piece they add is non-solid.
defCvar('r_scannedprops', 1, 0, 1, 'scanned CC0 hero clutter (0 = procedural props); map reload');
defCvar('map_clutter', 1, 0, 1, 'street wear decals and ground clutter; map reload');
defCvar('map_roofdetail', 1, 0, 1, 'varied background facades, roof blocks and skyline; map reload');
function flag(opts, key, cvar) {
  if (opts[key] != null) return !!opts[key];
  try { const q = typeof location !== 'undefined' ? new URLSearchParams(location.search).get(cvar) : null; if (q != null) World.cvar[cvar] = +q; } catch { /* no URL */ }
  return (World.cvar?.[cvar] ?? 1) !== 0;
}

const ASSET_IDS = ['wicker_basket_01', 'wicker_basket_02', 'wooden_crate_02', 'plastic_crate_03', 'planter_pot_clay', 'wooden_bucket_01', 'cardboard_box_01', 'wooden_stool_01'];

async function optional(path, what) {
  try { return await import(path); } catch (err) { console.warn(`[qasr] ${what} unavailable:`, err.message); return null; }
}

export async function buildMap(opts = {}) {
  let textures = opts.textures;
  if (textures === undefined) {
    try { textures = (await import('../art/textures.js')).TextureLib || null; } catch { textures = null; }
  }
  let props = opts.props;
  if (props === undefined) props = await optional('./props.js', 'props.js');
  const K = new Kit({ textures, props });
  K.flags = { scanned: flag(opts, 'scannedProps', 'r_scannedprops'), clutter: flag(opts, 'clutter', 'map_clutter'), roofDetail: flag(opts, 'roofDetail', 'map_roofdetail') };
  // scanned CC0 hero clutter (instanced); any model that fails to load falls back to its
  // procedural stand-in, so a missing asset never breaks the map (and Node uses fallbacks)
  const gl = opts.assets === false || !K.flags.scanned || !K.flags.clutter ? null : await optional('./props/gltf.js', 'assets');
  if (gl) {
    try { K.inst = new gl.Instancer(opts.assetModels || await gl.loadModels(ASSET_IDS)); } catch (err) { console.warn('[qasr] assets unavailable:', err.message); }
  }
  buildLayout(K);
  const dress = await optional('./qasr/dress.js', 'dressing');
  const decor = await optional('./qasr/decor.js', 'decor');
  const sky = await optional('./qasr/skyline.js', 'skyline');
  try { dress?.build?.(K); } catch (err) { console.warn('[qasr] dressing failed:', err); }
  const clut = await optional('./qasr/clutter.js', 'clutter');
  if (K.flags.clutter) try { clut?.heroClutter?.(K); } catch (err) { console.warn('[qasr] hero clutter failed:', err); }
  try { sky?.build?.(K); } catch (err) { console.warn('[qasr] skyline failed:', err); }
  // surface-layer paint (dust, grime, worn plaster, wet) for the materials that read it
  if (opts.paint !== false) { K.matOpts = MAT_OPTS; K.painter = makePainter(K); }
  K.texWorldOver = { polished_stone: 64, flagstone: 128 };
  K.floorTess = 72;
  if (opts.decor !== false && decor) { K.decorators.push(decor.decorate); K.roofDecorators.push(decor.decorateRoofs); if (K.flags.roofDetail) { K.facadeHook = decor.roofFacades; K.roofFinish = decor.roofFinish; } }
  if (opts.decor !== false && clut && K.flags.clutter) K.decorators.push(clut.clutter);
  if (opts.decor !== false && clut && K.flags.roofDetail) K.decorators.push(clut.massing);
  const out = K.finish();
  out.root.name = 'qasr';
  if (K.inst?.count) { try { out.root.add(K.inst.build()); } catch (err) { console.warn('[qasr] asset instancing failed:', err); } }

  const callouts = {};
  const names = {};
  for (const [key, x0, y0, z0, x1, y1, z1, label] of CALLOUTS) { callouts[key] = zone(key, x0, y0, z0, x1, y1, z1); names[key] = label; }

  // Raiders: in the riverbed facing north toward the three exits. Wardens: citadel court facing south.
  const T = [], CT = [];
  for (const [x, y] of [[-300, -2430], [-200, -2430], [-100, -2430], [0, -2430], [100, -2430], [200, -2430], [300, -2430],
    [-250, -2330], [-150, -2330], [-50, -2330], [50, -2330], [150, -2330], [250, -2330], [0, -2250]]) {
    T.push({ pos: S(x, y, Z.wadi + 2), yaw: 90 });
  }
  for (const [x, y] of [[-300, 1500], [-200, 1500], [-100, 1500], [0, 1500], [100, 1500], [200, 1500], [300, 1500],
    [-250, 1400], [-150, 1400], [-50, 1400], [50, 1400], [150, 1400], [250, 1400], [0, 1300]]) {
    CT.push({ pos: S(x, y, Z.cit + 2), yaw: 270 });
  }

  return {
    root: out.root,
    collision: out.collision,
    spawns: { T, CT },
    bombsites: {
      A: zone('A', -1780, -50, 80, -1100, 570, 300),
      B: zone('B', 1210, -150, 50, 1890, 450, 300),
    },
    buyzones: {
      T: zone('T', -700, -2550, -20, 700, -2000, 200),
      CT: zone('CT', -550, 1100, 230, 550, 1650, 420),
    },
    // late-morning sun high in the south-east: shafts slant north-west through the souk skylights
    sun: { dir: new THREE.Vector3(-0.52, -0.92, -0.46).normalize(), color: new THREE.Color(0xfff0d8), intensity: 3.3 },
    ambient: { sky: new THREE.Color(0xa7c6ea), ground: new THREE.Color(0xc0a27a), intensity: 1.0 },
    fog: { color: new THREE.Color(0xe2d3b6), density: 0.00005 },
    walkable: out.walkable,
    // standing water near the broken pipe in Dye Alley (audio: splash footsteps)
    puddles: (K.puddles || []).map((q) => ({ pos: S(q.pos[0], q.pos[1], q.pos[2]), radius: q.radius })),
    callouts,
    calloutNames: names,
    soundEmitters: K.emitters.map((e) => ({ name: e.type, type: e.type, pos: S(e.pos[0], e.pos[1], e.pos[2]), radius: e.radius })),
    name: 'Qasr',
    source: true,
    regions: K.regions.map((R) => ({ id: R.id, poly: R.pts.map((p) => [p.x, p.y, p.z]), ceil: R.ceil })),
    stats: { ...K.stats, decor: K.decorStats, clutter: K.clutterStats, assets: K.inst?.count ?? 0, massing: K.massingStats, sky: K.skylineStats, flags: K.flags },
  };
}
export const buildQasr = buildMap;
