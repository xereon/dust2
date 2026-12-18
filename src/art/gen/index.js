// Registry of every material / decal definition. Keys are the CONTRACT §5 names.
import * as masonry from './masonry.js';
import * as ground from './ground.js';
import * as wood from './wood.js';
import * as metal from './metal.js';
import * as cloth from './cloth.js';
import * as misc from './misc.js';
import * as setting from './setting.js';
import { DECALS as DECAL_DEFS, DETAIL as DETAIL_DEF, DETAILS as DETAILS_DEF } from './decals.js';
import { C } from './util.js';

// Flat colours used before the bake finishes (and in Node tests).
export const FALLBACK = {
  sand_floor: 0xcbb285, sand_blend: 0xc4a97a, gravel: 0xa99a82, concrete_wall: 0xb9ad98,
  concrete_floor: 0xa89c88, plaster_wall: 0xd9c49c, plaster_trim: 0xcdb58a, brick_tan: 0xc0976a,
  brick_red: 0x9a5a3e, stone_block: 0xc2ad86, stone_wall: 0xb5a17c, rubble: 0x9e8f76,
  wood_planks: 0x8a6440, wood_crate: 0x9b7447, wood_door: 0x6e4a2c, metal_door: 0x5b6f78,
  metal_grate: 0x555a5c, metal_beam: 0x5e5a55, metal_barrel: 0x3f5a6a, tile_floor: 0xb89a74,
  tile_wall: 0xc9b89a, cloth_awning: 0x8d3a2a, cloth_tarp: 0x6b6b4a, rope: 0x9b8660,
  sandbag: 0xb09a72, arch_stone: 0xcab790, roof_tile: 0x9a5a3a, window_frame: 0x4b3a2a,
  glass: 0x88a0a8, poster: 0xc8b8a0, crate_label: 0x9b7447,
  // CS2-palette additions
  plaster_white: 0xe0d9cb, plaster_band_ochre: 0xcfa24e, plaster_band_teal: 0x629c8c,
  cobblestone: 0xb3a792, paving_setts: 0xb8ae9c, asphalt: 0x7d7670, curb_redwhite: 0xb8a8a0,
  flagstone: 0xcdb48f, adobe: 0xcc9860, wood_shutter: 0x4f8a5e,
  // SIROCCO palette
  shutter_blue: 0x3f7fae, shutter_green: 0x4d8a62, cedar: 0x8f5232, zellige: 0x3c6a8e, brass: 0xc9a25a,
  polished_stone: 0xd8cbb0, wet_stone: 0x6e675d, rug: 0x7a2e26, canvas_stripe: 0x6a7c92,
  limewash: 0xe8e3d8, ochre_plaster: 0xc89a60,
};

const hex = (n) => '#' + n.toString(16).padStart(6, '0');
const placeholder = (key) => ({
  world: 128, normal: 1, ao: 0.6, surface: 'default', seed: 99,
  glsl: `void surface(vec2 uv, inout Surf o) {
  float n = fbmU(uv, 8.0, 5, 0.5, 1.0);
  o.h = 0.3 * n;
  o.col = ${C(hex(FALLBACK[key]))} * (0.9 + 0.15 * n);
  o.rough = 0.85;
}`,
});

const ALL = { ...masonry, ...ground, ...wood, ...metal, ...cloth, ...misc, ...setting };
export const DEFS = {};
for (const k of Object.keys(FALLBACK)) DEFS[k] = ALL[k] || placeholder(k);
// anti-tiling height-blend depth: crisp for discrete elements (stones overlap mortar),
// soft for continuous surfaces (plaster, sand) so seams never read as straight cuts
const BLEND = { rock: 0.14, brick: 0.12, gravel: 0.12, tile: 0.14 };
for (const d of Object.values(DEFS)) d.blendDepth ??= BLEND[d.surface] ?? 0.35;
// strictly gridded layouts: offset copies would break course alignment -> macro variation only
for (const k of ['tile_wall', 'tile_floor', 'brick_tan', 'brick_red', 'paving_setts', 'wood_planks', 'roof_tile', 'curb_redwhite'])
  if (DEFS[k]) DEFS[k].antiTile = false;

// Parallax occlusion (TextureLib pom option, default on at high/ultra): depth = world units
// spanned by ORM.a 0..1. hRange/hMid re-normalise the baked height so faces sit near the
// top of the range (contact edges don't look sunk) and joints use the full depth.
//            depth  hRange hMid
const POM = {
  stone_block:  [3.2, 1.6, 0.72],
  stone_wall:   [3.6, 2.2, 0.66],
  arch_stone:   [2.6, 1.6, 0.72],
  cobblestone:  [2.4, 0.75, 0.66],
  paving_setts: [1.8, 0.6, 0.7],
  flagstone:    [2.0, 0.6, 0.7],
  brick_tan:    [2.0, 0.7, 0.66],
  brick_red:    [2.0, 0.7, 0.66],
  adobe:        [2.4, 1.4, 0.66],
  wet_stone:    [1.8, null, null],
  cedar:        [1.2, null, null],
  zellige:      [0.4, null, null],
};
for (const [k, [depth, hr, hm]] of Object.entries(POM)) {
  const d = DEFS[k];
  if (!d) continue;
  d.pom = { depth };
  if (hr != null) d.hRange = hr;
  if (hm != null) d.hMid = hm;
  // anti-tile blend depth is measured in ORM.a: keep it in world units across the rescale
  if (hr != null && d.blendDepth != null) d.blendDepth /= hr;
}

// Whitewash family: sunlit lime must stay below ~0.75 linear or it clips with no detail;
// stronger relief + detail grain so the streaked finish reads in full sun.
for (const k of ['plaster_white', 'limewash', 'plaster_trim', 'plaster_band_teal', 'plaster_band_ochre']) {
  const d = DEFS[k];
  if (!d) continue;
  d.albedoMax = 0.75;
  d.normal = Math.max(d.normal ?? 1, 1.25);
  d.detailStrength = 0.85;
}

export const DECALS = DECAL_DEFS;
export const DETAIL = DETAIL_DEF;
export const DETAILS = DETAILS_DEF;
