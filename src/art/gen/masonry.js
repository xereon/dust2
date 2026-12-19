// Walls: lime plaster family, painted bands, adobe, stone, brick, concrete, tiles, roof.
// Heights are in world units (inches); world = units covered by one tile.
import { C } from './util.js';

const PLASTER_LOW = (seed) => /* glsl */`
void lowField(vec2 uv, out vec4 a, out vec4 b) { plasterLow(uv, ${seed.toFixed(1)}, a, b); }
`;

// Dominant Dust II wall: off-white lime plaster, soft grey-brown weathering, a few large
// feathered losses to render and brick. All wear is low-contrast with 20-60u falloffs.
export const plaster_white = {
  hero: true, world: 256, normal: 1.0, ao: 0.9, aoRadius: 6, cavity: 0.4, cavRough: 0.04,
  antiTile: true, macro: [0.10, 0.05], macro8: 0.15, surface: 'plaster', seed: 101,
  lowGlsl: PLASTER_LOW(0),
  glsl: /* glsl */`
void surface(vec2 uv, inout Surf o) {
  vec4 L = LOWA(uv), L2 = LOWB(uv);
  // more patches reach brick (about one break in three), edges stay feathered
  float cover = limePlaster(uv, L, L2, ${C('#ded8cb')}, ${C('#d0c6b2')}, 0.5, 0.9, 0.0, o);
  // soft weathering: wide grey-brown grime blooms + vertical run-off, both low contrast
  float bloom = smoothstep(0.1, 0.9, L.z) * (0.7 + 0.3 * L2.y);
  float runs = smoothstep(0.05, 0.6, L.w);
  vec3 g = mix(vec3(1.0), vec3(0.8, 0.78, 0.74), bloom * 0.55);
  g *= mix(vec3(1.0), vec3(0.82, 0.8, 0.77), runs * 0.5);
  o.col = mix(o.col, o.col * g, cover);
  float cr = crackNet(uv, 5.0, 0.25, 1.6, 40.0) * smoothstep(0.45, 0.55, o.h);
  o.h -= cr * 0.05; o.col *= 1.0 - cr * 0.06; o.ao = 1.0 - cr * 0.08;
}
`,
};

// Warm tan plaster, darker and earthier: tunnel interiors, back walls, old render. Soft damp
// darkening (large, smooth fields; no grey mottling). Map tints multiply this.
export const plaster_wall = {
  hero: true, world: 256, normal: 1.0, ao: 0.9, aoRadius: 6, cavity: 0.4, cavRough: 0.04,
  antiTile: true, macro: [0.10, 0.05], surface: 'plaster', seed: 11,
  lowGlsl: PLASTER_LOW(7),
  glsl: /* glsl */`
void surface(vec2 uv, inout Surf o) {
  vec4 L = LOWA(uv), L2 = LOWB(uv);
  float cover = limePlaster(uv, L, L2, ${C('#a8957a')}, ${C('#9a8770')}, 0.38, 0.0, 7.0, o);
  // damp blooms: warm umber, wide soft falloff; slight smooth run-off
  float damp = smoothstep(0.15, 0.95, L.z);
  float runs = smoothstep(0.1, 0.7, L.w);
  vec3 g = mix(vec3(1.0), vec3(0.8, 0.76, 0.7), damp * 0.5);
  g *= mix(vec3(1.0), vec3(0.88, 0.85, 0.8), runs * 0.4);
  o.col = mix(o.col, o.col * g, cover);
  o.rough = mix(o.rough, o.rough + 0.03 * damp, cover);
  float cr = crackNet(uv, 5.0, 0.3, 1.6, 40.0) * smoothstep(0.45, 0.55, o.h);
  o.h -= cr * 0.05; o.col *= 1.0 - cr * 0.06; o.ao = 1.0 - cr * 0.08;
}
`,
};

// Ledges, cornices, window surrounds: smoother, paler, edge-worn.
export const plaster_trim = {
  world: 128, normal: 0.9, ao: 0.8, aoRadius: 5, cavity: 0.35, antiTile: true, macro: [0.08, 0.04],
  surface: 'plaster', seed: 31,
  lowGlsl: PLASTER_LOW(31),
  glsl: /* glsl */`
void surface(vec2 uv, inout Surf o) {
  limePlaster(uv, LOWA(uv), LOWB(uv), ${C('#e8e3d8')}, ${C('#d9d1c2')}, 0.5, 0.9, 31.0, o);
  o.col *= mix(vec3(1.0), vec3(0.86, 0.84, 0.8), LOWA(uv).z * 0.3);
}
`,
};

// Painted lower band (use as its own strip of wall ~48-64u tall; tiles both ways).
function band(paint0, paint1, grime, loss, seed) {
  return {
    world: 128, normal: 1.0, ao: 0.9, aoRadius: 5, cavity: 0.4, antiTile: true, macro: [0.08, 0.05],
    surface: 'plaster', seed,
    lowGlsl: PLASTER_LOW(seed),
    glsl: /* glsl */`
void surface(vec2 uv, inout Surf o) {
  vec4 L = LOWA(uv), L2 = LOWB(uv);
  float cover = limePlaster(uv, L, L2, ${C('#e2dccf')}, ${C('#d6ccb8')}, 0.66, 0.4, 3.0, o);
  // paint film: gentle sun fade, clustered flaking to the lime below, horizontal scuffs
  vec3 pc = mix(${C(paint0)}, ${C(paint1)}, sat(L2.z * 0.6 + 0.45));
  float dens = L2.w;                                   // where the paint is failing
  float chips = fbmU(uv, 10.0, 3, 0.5, 61.0) + 0.06 * gnU(uv, 60.0, 62.0);
  float scuff = fbm(uv * vec2(3.0, 36.0), vec2(3.0, 36.0), 3, 0.5, 63.0);
  float fn = 0.8 * chips + 0.6 * dens + 0.08 * scuff;
  float lost = smoothstep(${loss.toFixed(3)}, ${(loss + 0.012).toFixed(3)}, fn);
  float edge = smoothstep(${(loss - 0.08).toFixed(3)}, ${loss.toFixed(3)}, fn) * (1.0 - lost);
  float paint = cover * (1.0 - lost);
  pc *= mix(vec3(1.0), vec3(${grime}), L.z * 0.6);
  pc *= 0.975 + 0.025 * fbmU(uv, 40.0, 2, 0.5, 65.0);
  pc *= 1.0 - 0.06 * edge;
  o.col = mix(o.col, pc, paint);
  o.h += paint * 0.035;
  o.rough = mix(o.rough, 0.72 + 0.12 * L.z, paint);
}
`,
  };
}
export const plaster_band_teal = band('#5a9888', '#6ea696', '0.86, 0.85, 0.8', 0.52, 71);
export const plaster_band_ochre = band('#c89a48', '#d0a65a', '0.88, 0.86, 0.84', 0.62, 72);

// B-site earthen render over mud brick: orange-tan, lumpy, trowel swirls, straw flecks.
export const adobe = {
  world: 192, normal: 1.1, ao: 1.0, aoRadius: 7, cavity: 0.4, antiTile: true, macro: [0.12, 0.05],
  surface: 'plaster', seed: 81,
  lowGlsl: /* glsl */`
void lowField(vec2 uv, out vec4 a, out vec4 b) {
  a = vec4(flakeField(uv, 3.0, 10.0), fbmU(uv, 2.0, 3, 0.5, 20.0), stainField(uv, 3.0, 21.0), warpFbm(uv, 10.0, 0.06, 4, 2.0));
  b = vec4(0.0);
}
`,
  glsl: /* glsl */`
void surface(vec2 uv, inout Surf o) {
  vec4 L = LOWA(uv);
  float low = fbmU(uv, 4.0, 4, 0.5, 1.0);
  float lump = L.w + 0.4 * fbmU(uv, 30.0, 2, 0.5, 5.0);
  float grain = fbmU(uv, 110.0, 2, 0.6, 3.0);
  float hA = 0.9 + 0.14 * low + 0.08 * lump + 0.018 * grain;
  // exposed mud bricks where the render has washed away
  float n = L.x + 0.2 * fbmU(uv, 24.0, 3, 0.5, 6.0);
  float lost = smoothstep(0.55, 0.565, n);
  Cell b = bricks(uv, 18.0, 8.0, 0.5, 11.0);
  float e = b.edge + 0.0016 * gnU(uv, 40.0, 12.0);
  float face = smoothstep(0.002, 0.009, e);
  float hB = face * (0.3 + 0.05 * fbmU(uv + b.rnd, 20.0, 3, 0.5, 13.0)) - 0.1;
  vec3 cB = mix(${C('#b07a4a')}, ${C('#c28e5a')}, b.rnd) * (0.93 + 0.06 * grain);
  cB = mix(${C('#a58a68')}, cB, face);
  // straw flecks
  vec4 sp = sparse(uv * 90.0, vec2(90.0), 0.35, 14.0);
  float straw = (1.0 - smoothstep(0.02, 0.06, abs(dot(sp.zw, normalize(vec2(1.0, 0.35 + sp.y))))))
              * (1.0 - smoothstep(0.1, 0.35, sp.x));
  vec3 ca = mix(${C('#cf9c62')}, ${C('#bf8a54')}, sat(L.y * 0.7 + 0.5));
  ca = mix(ca, ${C('#dab07c')}, sat(lump * 0.8) * 0.35);
  ca *= 0.96 + 0.04 * grain;
  ca *= mix(vec3(1.0), vec3(0.85, 0.81, 0.77), L.z * 0.5);
  ca = mix(ca, ${C('#e0c290')}, straw * 0.5);
  float cr = crackNet(uv, 6.0, 0.22, 1.1, 30.0) * (1.0 - lost);
  o.h = mix(hA, hB, lost) - cr * 0.1;
  o.col = mix(ca, cB, lost) * (1.0 - cr * 0.18);
  o.rough = mix(0.93, 0.96, lost);
  o.ao = 1.0 - cr * 0.3;
}
`,
};

// Pale sandstone ashlar with rounded, eroded arrises and recessed mortar.
export const stone_block = {
  hero: true, world: 256, normal: 1.1, ao: 0.9, aoRadius: 6, cavity: 0.4, cavRough: 0.03,
  antiTile: false, macro: [0.08, 0.04], surface: 'rock', seed: 21,
  lowGlsl: /* glsl */`
void lowField(vec2 uv, out vec4 a, out vec4 b) {
  a = vec4(stainField(uv, 3.0, 14.0), fbmU(uv, 10.0, 3, 0.5, 1.0), fbmU(uv + 0.3, 10.0, 3, 0.5, 2.0), fbmU(uv, 5.0, 3, 0.5, 15.0));
  b = vec4(0.0);
}
`,
  glsl: /* glsl */`
// Dressed limestone: flat faces, ~1u light recessed mortar, chipped (not pillowed) arrises,
// strong per-block value variance.
void surface(vec2 uv, inout Surf o) {
  vec4 L = LOWA(uv);
  vec2 wu = uv + vec2(0.0008 * L.y, 0.0006 * L.z);
  Cell c = ashlar(wu, 8.0, 3.0, 5.0, 0.45, 3.0);
  vec3 hr = hash3(c.id, 9.0);
  float e = roundEdge(c, 0.004);
  float ero = fbmU(uv, 30.0, 3, 0.55, 4.0);
  float mortarW = 0.0018 + 0.0008 * vnU(uv, 20.0, 6.0);          // ~0.5-0.65u half-width
  float eN = e - mortarW + 0.0012 * ero;
  // chips bitten out of the arrises: noisy, clustered, a few u deep into the face
  float chipN = fbmU(uv, 36.0, 3, 0.5, 16.0) + 0.3 * hr.z;
  float chip = (1.0 - smoothstep(0.0, 0.004 + 0.008 * sat(chipN), eN)) * smoothstep(0.45, 0.6, chipN);
  float face = smoothstep(0.0, 0.0016, eN);                      // ~0.4u bevel
  float bump = fbmU(uv + c.rnd * 7.31, 8.0, 4, 0.5, 6.0);
  float fine = fbmU(uv, 110.0, 2, 0.5, 7.0);
  vec4 pit = sparse(uv * 60.0, vec2(60.0), mix(0.0, 0.1, smoothstep(0.85, 1.0, hr.x)), 8.0);
  float pits = (1.0 - smoothstep(0.1, 0.22, pit.x * (0.8 + 0.5 * pit.y))) * step(0.0, pit.y);
  // per-block relief: each face is slightly proud/recessed, tilted and gently domed
  float tilt = dot(c.local - 0.5, hr.xy - 0.5) * 0.9;
  vec2 lq = (c.local - 0.5) * 2.0;
  float dome = 0.25 * (1.0 - dot(lq * lq, vec2(0.5)));
  float proud = 0.35 * (hash1(c.id, 23.0) - 0.5);
  float hS = face * (0.9 + proud + dome + 0.14 * bump + 0.006 * fine + tilt - 0.15 * pits) - 0.5 * chip;
  float mf = fbmU(uv, 140.0, 2, 0.6, 12.0);
  float hM = 0.08 + 0.02 * mf;
  hS = max(hS, (0.45 + 0.1 * tilt) * face);                      // faces never sink to mortar level
  o.h = max(hS, hM);
  float isM = 1.0 - smoothstep(0.0, 0.06, hS - hM);
  // per-block value + hue variance (the main thing that kills the 'toy' look)
  vec3 sc = mix(${C('#d4c09a')}, ${C('#c3aa80')}, hr.y);
  sc = mix(sc, ${C('#ddd0b2')}, smoothstep(0.6, 1.0, hr.z) * 0.7);
  sc = mix(sc, ${C('#b89a72')}, smoothstep(0.78, 1.0, c.rnd) * 0.7);
  sc *= 0.8 + 0.3 * hash1(c.id, 19.0);
  float mot = fbmU(uv + c.rnd * 3.1, 14.0, 4, 0.55, 13.0);
  sc *= 0.96 + 0.05 * mot + 0.02 * fine;
  sc = mix(sc, sc * 1.05 + 0.01, chip);                           // fresh breaks are paler
  sc *= 1.0 - pits * 0.12;
  sc *= mix(vec3(1.0), vec3(0.86, 0.83, 0.78), L.x * 0.45);
  sc *= 1.0 - 0.08 * smoothstep(0.2, 0.7, L.w);                   // soft weathering drift
  sc = mix(vec3(luma(sc)), sc, 0.82) * 0.92;                      // weathered limestone, not toy yellow
  vec3 mc = ${C('#cfc2a6')} * (0.92 + 0.06 * mf);                // pale lime mortar
  mc *= mix(vec3(1.0), vec3(0.9, 0.88, 0.84), L.x * 0.4);
  o.col = mix(sc, mc, isM);
  o.rough = mix(0.8 + 0.04 * mot + 0.06 * pits + 0.05 * chip, 0.95, isM);
  o.ao = 1.0 - pits * 0.2;
}
`,
};

// Rounded field stones set in mortar (wall bases, B site plinths).
export const stone_wall = {
  world: 128, normal: 1.2, ao: 1.0, aoRadius: 7, cavity: 0.55, antiTile: true, macro: [0.1, 0.04],
  surface: 'rock', seed: 41,
  glsl: /* glsl */`
// B-site walls: roughly coursed rubble blocks bedded in mud mortar, warm orange-tan,
// partly smeared over with adobe render.
void surface(vec2 uv, inout Surf o) {
  vec2 wu = uv + 0.004 * vec2(fbmU(uv, 8.0, 3, 0.5, 1.0), fbmU(uv + 0.3, 8.0, 3, 0.5, 2.0));
  Cell c = ashlar(wu, 9.0, 4.0, 7.0, 0.5, 3.0);
  vec3 hr = hash3(c.id, 9.0);
  float ero = fbmU(uv, 20.0, 4, 0.55, 4.0);
  float e = roundEdge(c, 0.02) + 0.006 * ero + 0.0015 * gnU(uv, 80.0, 5.0) - 0.004 * hr.z;
  float prof = pillow(e - 0.004, 0.022);
  float bump = fbmU(uv + c.rnd * 5.1, 10.0, 4, 0.55, 6.0);
  float fine = fbmU(uv, 70.0, 2, 0.5, 7.0);
  float tilt = dot(c.local - 0.5, hr.xy - 0.5) * 1.2;
  float hS = 1.5 * prof + (0.3 * bump + 0.04 * fine + tilt) * prof;
  float mf = fbmU(uv, 90.0, 2, 0.6, 12.0);
  float hM = 0.65 + 0.06 * mf + 0.08 * fbmU(uv, 14.0, 2, 0.5, 13.0);
  float hStone = max(hS, hM);
  float isM = 1.0 - smoothstep(0.0, 0.12, hS - hM);
  vec3 sc = mix(${C('#c9a274')}, ${C('#b4895c')}, hr.y);
  sc = mix(sc, ${C('#d6b88c')}, smoothstep(0.6, 1.0, hr.z) * 0.7);
  sc = mix(sc, ${C('#9c7a58')}, smoothstep(0.8, 1.0, c.rnd) * 0.7);
  sc *= 0.92 + 0.08 * bump + 0.04 * fine;
  sc = mix(sc * 1.06, sc, prof);
  vec3 mc = ${C('#b8966c')} * (0.9 + 0.08 * mf);
  vec3 col = mix(sc, mc, isM);
  // adobe render smeared over parts of the wall
  float rn = 0.7 * warpFbm(uv, 3.0, 0.25, 4, 20.0) + 0.25 * fbmU(uv, 18.0, 3, 0.5, 21.0);
  float rend = smoothstep(0.32, 0.35, rn);
  float hR = 1.7 + 0.12 * fbmU(uv, 6.0, 3, 0.5, 22.0) + 0.03 * fine;
  vec3 rc = mix(${C('#cfa274')}, ${C('#c08f60')}, sat(fbmU(uv, 4.0, 3, 0.5, 23.0) * 0.7 + 0.5)) * (0.95 + 0.05 * fine);
  float st = stainField(uv, 3.0, 24.0);
  col = mix(col, rc, rend);
  col *= mix(vec3(1.0), vec3(0.82, 0.78, 0.72), st * 0.5);
  o.h = mix(hStone, max(hStone, hR), rend);
  o.col = col;
  o.rough = mix(mix(0.82 + 0.06 * hr.x, 0.95, isM), 0.93, rend);
}
`,
};

// Dressed arch voussoirs / quoins: big smooth sandstone blocks with chisel tooling.
export const arch_stone = {
  world: 128, normal: 1.0, ao: 0.9, aoRadius: 6, cavity: 0.45, antiTile: false, macro: [0.06, 0.03],
  surface: 'rock', seed: 51,
  glsl: /* glsl */`
void surface(vec2 uv, inout Surf o) {
  Cell c = ashlar(uv, 3.0, 2.0, 2.0, 0.2, 1.0);
  vec3 hr = hash3(c.id, 2.0);
  float e = roundEdge(c, 0.03) + 0.0025 * fbmU(uv, 14.0, 4, 0.55, 3.0);
  float prof = pillow(e - 0.004, 0.03);
  vec2 dq = hr.x > 0.5 ? vec2(uv.x + uv.y, uv.x - uv.y) : vec2(uv.x - uv.y, uv.x + uv.y);
  float tool = fbm(dq * vec2(90.0, 12.0), vec2(90.0, 12.0), 2, 0.5, 4.0);
  float bump = fbmU(uv + c.rnd, 6.0, 4, 0.5, 5.0);
  float hS = 1.4 * prof + (0.08 * bump + 0.014 * tool) * prof;
  o.h = max(hS, 0.35);
  float isM = 1.0 - smoothstep(0.0, 0.1, hS - 0.35);
  vec3 sc = mix(${C('#dcc9a0')}, ${C('#cdb487')}, hr.y) * (0.97 + 0.04 * bump);
  float st = stainField(uv, 3.0, 6.0);
  sc *= mix(vec3(1.0), vec3(0.86, 0.83, 0.78), st * 0.45);
  sc = mix(sc * 1.04, sc, prof);
  o.col = mix(sc, ${C('#b3a084')}, isM);
  o.rough = mix(0.78 + 0.02 * tool, 0.95, isM);
}
`,
};

function brick(c0, c1, cBurnt, mortar, rows, cols, seed, world, rough) {
  return {
    world, normal: 1.1, ao: 1.0, aoRadius: 5, cavity: 0.45, antiTile: true, macro: [0.08, 0.04],
    surface: 'brick', seed,
    glsl: /* glsl */`
void surface(vec2 uv, inout Surf o) {
  vec2 wu = uv + vec2(0.0, 0.0005 * gnU(uv, 12.0, 1.0));
  Cell b = bricks(wu, ${rows.toFixed(1)}, ${cols.toFixed(1)}, 0.5, 2.0);
  vec3 hr = hash3(b.id, 3.0);
  float ero = fbmU(uv, 40.0, 3, 0.55, 4.0);
  float mw = 0.12 * b.size.y;
  float e = roundEdge(b, 0.25 * b.size.y) + 0.05 * b.size.y * ero - 0.08 * b.size.y * hr.z;
  float prof = pillow(e - mw, 0.3 * b.size.y);
  float bump = fbmU(uv + hr.xy, 24.0, 3, 0.5, 5.0);
  vec4 pit = sparse(uv * 120.0, vec2(120.0), 0.3, 6.0);
  float pits = (1.0 - smoothstep(0.1, 0.28, pit.x)) * step(0.0, pit.y);
  float hB = prof * (0.55 + 0.1 * hr.x) + 0.03 * bump * prof - 0.1 * pits * prof;
  float mf = fbmU(uv, 150.0, 2, 0.6, 7.0);
  float hM = 0.12 + 0.02 * mf;
  o.h = max(hB, hM);
  float isM = 1.0 - smoothstep(0.0, 0.05, hB - hM);
  vec3 bc = mix(${C(c0)}, ${C(c1)}, hr.y);
  bc = mix(bc, ${C(cBurnt)}, smoothstep(0.8, 1.0, hr.x) * 0.8);
  bc *= 0.95 + 0.06 * fbmU(uv, 60.0, 3, 0.5, 8.0) + 0.03 * bump;
  bc = mix(bc * 1.06, bc, prof);
  float st = stainField(uv, 3.0, 9.0);
  bc *= mix(vec3(1.0), vec3(0.85, 0.82, 0.8), st * 0.5);
  vec3 mc = ${C(mortar)} * (0.9 + 0.08 * mf);
  o.col = mix(bc * (1.0 - pits * 0.2), mc, isM);
  o.rough = mix(${rough.toFixed(2)} + 0.02 * bump, 0.97, isM);
}
`,
  };
}
export const brick_tan = brick('#c49a6a', '#b48658', '#8f6444', '#c2b397', 16, 4, 61, 64, 0.86);
export const brick_red = brick('#a85a44', '#b8705a', '#7a3e30', '#c9bca4', 16, 4, 62, 64, 0.84);

// Cast concrete wall panels: V-seams, tie holes, water streaks, pores.
export const concrete_wall = {
  world: 128, normal: 1.0, ao: 0.9, aoRadius: 5, cavity: 0.4, antiTile: true, macro: [0.09, 0.05],
  surface: 'concrete', seed: 91,
  lowGlsl: /* glsl */`
void lowField(vec2 uv, out vec4 a, out vec4 b) {
  a = vec4(stainField(uv, 3.0, 5.0), streaks(uv, 26.0, 2.0, 6.0), fbmU(uv, 4.0, 3, 0.5, 1.0), fbmU(uv, 16.0, 3, 0.5, 4.0));
  b = vec4(0.0);
}
`,
  glsl: /* glsl */`
void surface(vec2 uv, inout Surf o) {
  vec4 L = LOWA(uv);
  float fine = fbmU(uv, 80.0, 3, 0.55, 2.0);
  vec4 pw = sparse(uv * 90.0, vec2(90.0), 0.4, 3.0);
  float pores = (1.0 - smoothstep(0.06, 0.2, pw.x)) * step(0.0, pw.y);
  float sx = abs(fract(uv.x * 2.0 + 0.25) - 0.5) / 2.0;
  float sy = abs(fract(uv.y * 1.0 + 0.1) - 0.5);
  float seam = 1.0 - smoothstep(0.0015, 0.004, min(sx, sy * 0.6));
  vec2 tg = fract(uv * vec2(4.0, 4.0) + vec2(0.125, 0.125)) - 0.5;
  float tie = 1.0 - smoothstep(0.02, 0.035, length(tg));
  o.h = 0.5 + 0.06 * L.z + 0.008 * fine - 0.1 * pores - 0.25 * seam - 0.18 * tie;
  vec3 c = mix(${C('#d3cdc1')}, ${C('#c3bbac')}, sat(L.z * 0.6 + 0.5));
  c *= 0.975 + 0.03 * L.w + 0.012 * fine;
  c *= mix(vec3(1.0), vec3(0.84, 0.83, 0.8), L.x * 0.5);
  c *= mix(vec3(1.0), vec3(0.8, 0.79, 0.77), L.y * 0.6);
  c *= 1.0 - 0.25 * pores - 0.15 * seam - 0.3 * tie;
  o.col = c;
  o.rough = 0.86 + 0.06 * L.x + 0.05 * pores;
}
`,
};

// Pale concrete ground slabs / rooftops: joints, cracks, dark water stains, dust.
export const concrete_floor = {
  world: 256, normal: 1.3, ao: 0.9, aoRadius: 5, cavity: 0.4, antiTile: true, macro: [0.12, 0.06],
  surface: 'concrete', seed: 92,
  lowGlsl: /* glsl */`
void lowField(vec2 uv, out vec4 a, out vec4 b) {
  a = vec4(fbmU(uv, 4.0, 3, 0.5, 1.0), fbmU(uv, 18.0, 3, 0.5, 5.0), warpFbm(uv, 3.0, 0.3, 4, 6.0), fbmU(uv, 5.0, 4, 0.5, 7.0));
  b = vec4(0.0);
}
`,
  glsl: /* glsl */`
void surface(vec2 uv, inout Surf o) {
  vec4 L = LOWA(uv);
  float fine = fbmU(uv, 110.0, 2, 0.55, 2.0);
  vec2 g = abs(fract(uv * 2.0) - 0.5);
  float joint = 1.0 - smoothstep(0.494, 0.4975, max(g.x, g.y));
  float cr = crackNet(uv, 5.0, 0.2, 0.9, 3.0);
  vec4 pw = sparse(uv * 150.0, vec2(150.0), 0.35, 4.0);
  vec4 ag = sparse(uv * 260.0, vec2(260.0), 0.5, 9.0);
  float agg = (1.0 - smoothstep(0.15, 0.4, ag.x)) * step(0.0, ag.y);
  float pores = (1.0 - smoothstep(0.06, 0.2, pw.x)) * step(0.0, pw.y);
  o.h = 0.5 + 0.08 * L.x + 0.02 * fine - 0.2 * joint - 0.06 * cr - 0.06 * pores + 0.03 * agg;
  vec3 c = mix(${C('#aca290')}, ${C('#8f8676')}, sat(L.x * 1.1 + 0.5));
  c *= 0.95 + 0.06 * L.y + 0.04 * fine;
  float wet = smoothstep(0.15, 0.6, L.z);
  c *= mix(vec3(1.0), vec3(0.7, 0.69, 0.67), wet * 0.55);
  float dust = smoothstep(-0.1, 0.6, L.w);
  c = mix(c, ${C('#bba786')} * (0.92 + 0.1 * fine), dust * 0.5);
  c = mix(c, c * mix(0.88, 1.1, fract(ag.y * 7.0)), agg);
  c *= 1.0 - 0.15 * joint - 0.16 * cr - 0.15 * pores;
  o.col = c;
  o.rough = 0.88 - 0.08 * wet + 0.05 * dust;
  o.ao = 1.0 - cr * 0.3;
}
`,
};

// Glazed ceramic wall tiles, crackled, some chipped to the terracotta body.
export const tile_wall = {
  world: 64, normal: 1.0, ao: 0.8, aoRadius: 4, cavity: 0.35, antiTile: true, macro: [0.06, 0.08],
  surface: 'tile', seed: 111,
  glsl: /* glsl */`
void surface(vec2 uv, inout Surf o) {
  Cell t = bricks(uv, 8.0, 8.0, 0.0, 1.0);
  vec3 hr = hash3(t.id, 2.0);
  float gw = 0.06 * t.size.x;
  float e = roundEdge(t, 0.08 * t.size.x);
  float face = pillow(e - gw, 0.06 * t.size.x);
  float chip = smoothstep(0.8, 0.82, fbmU(uv, 16.0, 4, 0.55, 3.0) + 0.3 * (1.0 - face) + 0.15 * hr.z);
  float craq = crackNet(uv, 14.0, 0.5, 0.8, 4.0);
  o.h = face * 0.3 - chip * 0.08 + 0.004 * gnU(uv + hr.xy, 12.0, 5.0);
  vec3 glaze = mix(${C('#e6e2d6')}, ${C('#d8d2c0')}, hr.y);
  glaze = mix(glaze, ${C('#5f9c96')}, (1.0 - step(0.5, abs(t.id.y - 2.0))) * 0.9);   // accent course
  glaze *= 1.0 - craq * 0.2;
  float st = stainField(uv, 3.0, 6.0);
  glaze *= mix(vec3(1.0), vec3(0.85, 0.83, 0.78), st * 0.4);
  vec3 body = ${C('#b87a56')} * (0.95 + 0.05 * gnU(uv, 80.0, 7.0));
  vec3 grout = ${C('#a79d8a')} * (0.92 + 0.08 * fbmU(uv, 120.0, 2, 0.5, 8.0));
  vec3 c = mix(glaze, body, chip);
  o.col = mix(grout, c, smoothstep(0.0, 0.2, face));
  o.rough = mix(0.95, mix(0.22 + 0.12 * st + 0.05 * craq, 0.9, chip), smoothstep(0.0, 0.2, face));
  o.ao = 1.0 - craq * 0.2;
}
`,
};

// Terracotta barrel (Spanish) roof tiles: courses along v, curved channels along u.
export const roof_tile = {
  world: 96, normal: 1.3, ao: 1.0, aoRadius: 6, cavity: 0.5, antiTile: false, macro: [0.1, 0.04],
  surface: 'tile', seed: 121,
  glsl: /* glsl */`
void surface(vec2 uv, inout Surf o) {
  float cols = 8.0, rows = 6.0;
  float x = uv.x * cols, y = uv.y * rows;
  float ci = floor(x), ri = floor(y);
  vec3 hr = hash3(vec2(ci, ri), 1.0);
  float fx = fract(x), fy = fract(y);
  float cap = mod(ci, 2.0);
  float arc = sin(fx * PI);
  float prof = mix(1.6 - 1.3 * arc, 1.0 + 2.2 * arc, cap);
  float lip = smoothstep(0.0, 0.85, 1.0 - fy) * 0.8 + smoothstep(0.93, 1.0, fy) * -0.7;
  float bump = fbmU(uv, 24.0, 3, 0.5, 2.0);
  o.h = prof + lip + 0.016 * bump + 0.05 * hr.x;
  vec3 c = mix(${C('#b8683f')}, ${C('#c98458')}, hr.y);
  c = mix(c, ${C('#9a5234')}, smoothstep(0.8, 1.0, hr.z) * 0.8);
  c *= 0.95 + 0.05 * fbmU(uv, 30.0, 3, 0.5, 3.0);
  float dust = smoothstep(0.0, 0.6, fbmU(uv, 6.0, 3, 0.5, 4.0)) * (1.0 - arc * cap);
  c = mix(c, ${C('#cdb38e')}, dust * 0.45);
  float lichen = smoothstep(0.55, 0.75, fbmU(uv, 12.0, 4, 0.5, 5.0));
  c = mix(c, ${C('#8f8a6a')}, lichen * 0.35);
  o.col = c;
  o.rough = 0.82 + 0.1 * dust;
}
`,
};
