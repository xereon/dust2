// Photoscanned CC0 base layers (Poly Haven; assets/CREDITS.md, packed by tools/texlab_scan.py).
//
// Each entry swaps a material key's procedural albedo / normal / ORM bake for a scanned set
// in assets/textures/<set>/ (albedo.webp sRGB, normal.webp OpenGL, orm.webp = AO, rough,
// metal, height in A). Everything layered on top stays: anti-tiling, macro, AT_MID, detail,
// paint / grime / wet / dust, POM (scan height), decals.
//
// Undo: cvar r_scanned 0 (live) or ?scanned=0 rebinds the untouched procedural bake with the
// base-uv scale back at 1 and a white tint, i.e. exactly the procedural look. The procedural
// bake is also the fallback for headless / Node and for any load error. Delete an entry here
// to drop one material back to procedural for good.
//
//   set:    folder under assets/textures/
//   mm:     physical width of one repeat (Poly Haven `dimensions`), so texel density is real
//   gain:   linear albedo multiplier (per channel or scalar) calibrating the scan to the
//           palette / plausible-albedo window (scans come in at very different exposures)
export const SCANNED = {
  // lime plaster / whitewash family: one clean stucco, warmed; mean ~0.5 linear (peaks <= ~0.75)
  plaster_white: { set: 'white_stucco_02', mm: 1800, gain: [1.18, 1.14, 1.05] },
  limewash:      { set: 'white_stucco_02', mm: 1800, gain: [1.20, 1.16, 1.07] },
  plaster_wall:  { set: 'white_stucco_02', mm: 1800, gain: [1.10, 1.05, 0.96] },
  plaster_trim:  { set: 'white_stucco_02', mm: 1800, gain: [1.14, 1.10, 1.02] },
  ochre_plaster: { set: 'yellow_plaster', mm: 2000, gain: [1.55, 1.40, 1.15] },
  adobe:         { set: 'sandstone_cracks', mm: 2000, gain: [0.92, 0.80, 0.66] },

  // masonry
  // scaled 2.5x past the scan's real 3 m so the citadel reads as monumental ashlar, not brick
  stone_block:   { set: 'sandstone_blocks_05', mm: 7500, gain: [1.08, 1.02, 0.92] },
  arch_stone:    { set: 'white_sandstone_blocks_02', mm: 2000, gain: [1.08, 1.02, 0.92] },
  stone_wall:    { set: 'stone_wall', mm: 2000, gain: [1.08, 1.02, 0.92] },
  rubble:        { set: 'stone_wall', mm: 2000, gain: [1.0, 0.95, 0.86] },
  brick_tan:     { set: 'yellow_bricks', mm: 2000, gain: [1.1, 1.04, 0.92] },

  // ground
  sand_floor:    { set: 'sand_01', mm: 1500, gain: [1.36, 1.26, 1.10] },
  sand_blend:    { set: 'sand_01', mm: 1500, gain: [1.28, 1.18, 1.02] },
  paving_setts:  { set: 'square_cobblestone', mm: 2000, gain: [2.0, 1.86, 1.62] },
  flagstone:     { set: 'red_sandstone_pavement', mm: 2150, gain: [2.0, 1.95, 1.85] },
  cobblestone:   { set: 'cobblestone_floor_05', mm: 2000, gain: [1.55, 1.48, 1.36] },
  tile_floor:    { set: 'terracotta_floor_tiles', mm: 2080, gain: [3.2, 3.0, 2.8] },
  roof_tile:     { set: 'clay_roof_tiles_02', mm: 2500, gain: [1.4, 1.35, 1.3] },

  // timber / metal
  wood_planks:   { set: 'wood_planks_grey', mm: 1500, gain: [2.5, 2.4, 2.25] },
  metal_beam:    { set: 'rusty_metal_02', mm: 1000, gain: 1.0 },
};

/** World units (1 u = 1 inch) one scanned repeat spans. */
export const scanWorld = (s) => s.mm / 25.4;
