// SIROCCO palette: materials for the sun-bleached hill town (all patterns original).
//   shutter_blue / shutter_green  painted louvred shutter leaves, peeling to silvered wood
//   cedar          warm carved cedar panels (eight-point star strapwork)
//   zellige        glazed tile mosaic: star rosettes, hand-made tilt per piece, recessed grout
//   brass          hammered brass, tarnish in the dimples, polished highs
//   polished_stone honed cream limestone slabs, faint veins, low roughness (souk floors, SSR)
//   wet_stone      rain-darkened limestone setts, glossy crowns, puddles in the low spots
//   rug            hand-knotted wool rug, one rug per uv square (border bands, medallion)
//   canvas_stripe  heavy striped awning canvas (indigo / cream), sun-faded
//   limewash       soft whitewash over rough masonry, brush marks, thin coats
//   ochre_plaster  warm ochre lime plaster with losses to render and brick
// Heights are world units; every noise uses integer frequencies so tiles stay seamless.
import { C } from './util.js';

const STAR = /* glsl */`
// signed distance-ish field of an eight-point star (union of a square and the same square
// turned 45 degrees), r = half-size; points at multiples of 45 degrees
float star8(vec2 p, float r) {
  vec2 q = abs(p);
  float a = max(q.x, q.y) - r;
  vec2 pr = abs(vec2(p.x + p.y, p.x - p.y) * 0.70710678);
  float b = max(pr.x, pr.y) - r;
  return min(a, b);
}
`;

function shutter(p0, p1, loss, seed) {
  return {
    world: 64, normal: 1.2, ao: 1.0, aoRadius: 5, cavity: 0.5, antiTile: false, surface: 'wood', seed,
    glsl: /* glsl */`
void surface(vec2 uv, inout Surf o) {
  float fw = 0.12;
  float rings, fib, check;
  bool stile = uv.x < fw || uv.x > 1.0 - fw || uv.y < 0.06 || uv.y > 0.94;
  float h, edgeWear;
  if (stile) {
    float g = woodGrain(uv, vec2(2.0, 20.0), 3.0, 1.0, uv.y > 0.06 && uv.y < 0.94, rings, fib, check);
    vec2 d = min(uv, 1.0 - uv);
    float e = min(abs(uv.x - (uv.x < 0.5 ? fw : 1.0 - fw)), abs(uv.y - (uv.y < 0.5 ? 0.06 : 0.94)));
    float ee = min(e, min(d.x, d.y));
    h = 1.0 + 0.3 * g + 0.3 * pillow(ee, 0.01);
    edgeWear = 1.0 - smoothstep(0.0, 0.015, ee);
  } else {
    float s = (uv.y - 0.06) / 0.88 * 16.0;
    float fs = fract(s);
    float g = woodGrain(uv, vec2(2.0, 40.0), floor(s), 2.0, false, rings, fib, check);
    h = 0.2 + 0.6 * fs + 0.2 * g - 0.5 * smoothstep(0.9, 1.0, fs);   // tilted slats
    edgeWear = smoothstep(0.78, 0.98, fs) + 0.6 * (1.0 - smoothstep(0.0, 0.08, fs));
  }
  vec3 wood = woodColour(0.5, 0.8, rings, fib, check);                // silvered under the paint
  // paint fails where water sits: slat lips, stile edges, the bottom of the leaf
  float n = fbmU(uv, 6.0, 4, 0.5, 5.0) + 0.3 * fbmU(uv, 30.0, 3, 0.5, 6.0) + 0.2 * rings
          + 0.4 * edgeWear + 0.3 * (1.0 - uv.y);
  float lost = smoothstep(${loss.toFixed(3)}, ${(loss + 0.02).toFixed(3)}, n);
  float lip = smoothstep(${(loss - 0.07).toFixed(3)}, ${loss.toFixed(3)}, n) * (1.0 - lost);   // lifted flake rims
  float tone = sat(fbmU(uv, 2.0, 3, 0.5, 7.0) + 0.5);
  vec3 pc = mix(${C(p0)}, ${C(p1)}, tone);
  pc = mix(pc, pc * 0.7 + vec3(0.16), smoothstep(0.35, 1.0, uv.y) * 0.4);   // chalky sun fade toward the top
  pc *= 0.95 + 0.06 * fib;
  pc *= 1.0 - 0.12 * lip;
  o.h = h + (1.0 - lost) * 0.06 + lip * 0.05;
  o.col = mix(pc, wood, lost);
  o.rough = mix(0.66 + 0.16 * tone, 0.86, lost);
}
`,
  };
}
export const shutter_blue = shutter('#2f6f9e', '#4a86b0', 0.74, 801);
export const shutter_green = shutter('#3f7a55', '#5b9270', 0.7, 802);

// Carved cedar: 2x2 framed panels per tile, each with a raised eight-point star strapwork,
// diagonal straps to the corners and a turned boss; dust and old wax in the sunk ground.
export const cedar = {
  world: 32, normal: 1.1, ao: 1.0, aoRadius: 5, cavity: 0.5, cavRough: 0.06, antiTile: false,
  surface: 'wood', seed: 803, hRange: 1.0, hMid: 0.62,
  glsl: STAR + /* glsl */`
void surface(vec2 uv, inout Surf o) {
  vec2 pid = floor(uv * 2.0);
  vec2 p = fract(uv * 2.0) - 0.5;
  float rings, fib, check;
  float g = woodGrain(uv, vec2(2.0, 24.0), pid.x + 2.0 * pid.y, 1.0, true, rings, fib, check);
  float fr = max(abs(p.x), abs(p.y));
  float frame = smoothstep(0.405, 0.415, fr);
  float groove = 1.0 - smoothstep(0.004, 0.014, abs(fr - 0.39));
  float s1 = star8(p, 0.2), s2 = star8(p, 0.115);
  float band = 1.0 - smoothstep(0.012, 0.022, abs(s1));
  float band2 = 1.0 - smoothstep(0.008, 0.016, abs(s2));
  vec2 a = abs(p);
  float diag = (1.0 - smoothstep(0.012, 0.02, abs(a.x - a.y) * 0.7071)) * step(0.0, s1 - 0.02) * (1.0 - frame);
  float boss = 1.0 - smoothstep(0.03, 0.05, length(p));
  float relief = max(max(band, band2), max(diag, boss));
  float edgeSoft = 0.06 * pillow(min(abs(s1), abs(s2)), 0.03);
  float hField = 0.45 + 0.4 * relief + 0.08 * boss + 0.02 * edgeSoft;
  float h = mix(hField, 1.0 + 0.03 * g, frame) - 0.22 * groove + 0.04 * g;
  vec3 cw = mix(${C('#7e4428')}, ${C('#a25e36')}, sat(0.5 + 0.5 * fib + 0.2 * g));
  cw *= 1.0 - 0.16 * rings;
  cw = mix(cw, cw * 0.5, check);
  float sunk = (1.0 - frame) * (1.0 - relief);
  cw = mix(cw, cw * vec3(0.7, 0.64, 0.58), sunk * 0.55);          // dust, old wax
  cw = mix(cw, cw * vec3(1.12, 1.08, 1.04), relief * 0.35);       // hand-polished highs
  o.h = h;
  o.col = cw;
  o.rough = mix(0.5 - 0.06 * relief, 0.74, sunk) + 0.04 * fib;
}
`,
};

// Zellige: 4x4 units per tile, each a cobalt star in an ivory ring cut into eight pieces,
// corner diamonds alternating green / ochre, manganese and turquoise kites between.
// Every piece is a hand-cut glazed tile: own tilt, value, chipped edges, recessed grout.
export const zellige = {
  size: 1024, world: 48, normal: 1.0, ao: 0.8, aoRadius: 3, cavity: 0.35, cavRough: 0.1, antiTile: false,
  surface: 'tile', seed: 804, hRange: 0.5, hMid: 0.65, detail: false,
  glsl: STAR + /* glsl */`
void surface(vec2 uv, inout Surf o) {
  vec2 gq = uv * 4.0;
  vec2 uid = floor(gq);
  vec2 p = fract(gq) - 0.5;
  float sc = star8(p, 0.19), sr = star8(p, 0.31);
  vec2 q = p - sign(p) * 0.5;
  float dm = abs(q.x) + abs(q.y) - 0.16;
  float ang = atan(p.y, p.x) + PI;
  float sector = floor(ang / (PI / 4.0));
  float am = mod(ang, PI / 4.0);
  float dl = length(p) * sin(min(am, PI / 4.0 - am));
  float region, gd;
  vec2 pid;
  vec3 base;
  float par = mod(uid.x + uid.y, 2.0);
  if (sc < 0.0) {
    region = 0.0; pid = uid * 16.0; gd = -sc;
    base = ${C('#1d4c8c')};
  } else if (sr < 0.0) {
    region = 1.0; pid = uid * 16.0 + vec2(1.0 + sector, 0.0); gd = min(min(sc, -sr), dl);
    base = ${C('#e4dece')};
  } else if (dm < 0.0) {
    vec2 cid = mod(uid + step(0.0, p), 4.0);
    region = 2.0; pid = cid * 16.0 + vec2(11.0, 3.0); gd = -dm;
    base = mod(cid.x + cid.y, 2.0) < 0.5 ? ${C('#2f6a4c')} : ${C('#c48a2c')};
  } else {
    float ex = abs(p.x) > abs(p.y) ? sign(p.x) : 2.0 * sign(p.y);
    region = 3.0; pid = uid * 16.0 + vec2(5.0 + ex, 7.0);
    gd = min(min(sr, dm), 0.5 - max(abs(p.x), abs(p.y)));
    base = par < 0.5 ? ${C('#3a332e')} : ${C('#2b7f80')};
  }
  vec3 hr = hash3(pid, 5.0);
  float grout = 1.0 - smoothstep(0.006, 0.013, gd);
  float edge = 1.0 - smoothstep(0.013, 0.03, gd);
  // chipped glaze along some piece edges, exposing the terracotta body
  float chip = edge * smoothstep(0.66, 0.72, fbmU(uv, 48.0, 3, 0.5, 6.0) + 0.2 * hr.z) * (1.0 - grout) * step(0.6, hr.x);
  float tilt = dot(p, hr.xy - 0.5) * 0.12;
  float peel = 0.006 * fbmU(uv, 96.0, 2, 0.5, 7.0);               // orange-peel glaze
  float hPiece = 1.0 + tilt + peel + 0.04 * pillow(gd - 0.01, 0.025) - 0.1 * chip;
  o.h = mix(hPiece, 0.62 + 0.02 * fbmU(uv, 140.0, 2, 0.5, 8.0), grout);
  vec3 gc = base * (0.9 + 0.2 * hr.y);
  gc = mix(gc, gc * 1.15 + 0.02, edge * 0.35);                   // glaze thins at the edges
  gc *= 0.97 + 0.04 * fbmU(uv + hr.xy, 20.0, 2, 0.5, 9.0);
  vec3 body = ${C('#b07650')};
  vec3 gr = ${C('#b6ad9b')} * (0.9 + 0.1 * fbmU(uv, 120.0, 2, 0.5, 10.0));
  o.col = mix(mix(gc, body, chip), gr, grout);
  o.rough = mix(mix(0.07 + 0.06 * hr.x + 0.05 * edge, 0.85, chip), 0.92, grout);
}
`,
};

// Hammered brass (lamps, trays, door furniture): metal, tarnish settles in the dimples,
// a green-grey patina in the worst of it, handled highs stay bright and smooth.
export const brass = {
  world: 32, normal: 0.9, ao: 0.6, aoRadius: 3, cavity: 0.2, cavRough: 0.08, antiTile: true, macro: [0.06, 0.05],
  surface: 'metal', seed: 805, metal: true, detail: false,
  glsl: /* glsl */`
void surface(vec2 uv, inout Surf o) {
  vec2 w = worleyF1(uv * 18.0, vec2(18.0), 0.9, 1.0);
  float fine = fbmU(uv, 40.0, 3, 0.5, 2.0);
  float h = 0.05 * w.x * w.x + 0.006 * fine;
  // tarnish: a soft overall dulling, darker in the dimple bottoms and in a few blooms
  float bloom = smoothstep(0.25, 0.75, fbmU(uv, 4.0, 4, 0.5, 3.0));
  float tarn = sat(0.25 * bloom + 0.6 * (1.0 - smoothstep(0.0, 0.3, w.x)) * (0.4 + bloom));
  vec3 br = ${C('#e0b96a')} * (0.96 + 0.08 * fract(w.y * 7.0));
  vec3 c = mix(br, ${C('#8a6a3c')}, tarn * 0.7);
  c = mix(c, ${C('#6b7460')}, smoothstep(0.75, 1.0, tarn) * 0.35);
  o.h = h;
  o.col = c;
  o.metal = 1.0 - 0.7 * smoothstep(0.7, 1.0, tarn);
  o.rough = mix(0.2, 0.55, tarn) + 0.04 * fbmU(uv, 60.0, 2, 0.5, 4.0);
}
`,
};

// Honed cream limestone slabs (souk floor): large running-bond slabs, faint warped veins,
// fossil specks, polished to a low roughness with duller traffic lanes.
export const polished_stone = {
  world: 128, normal: 0.7, ao: 0.6, aoRadius: 4, cavity: 0.25, cavRough: 0.15, antiTile: false, macro: [0.06, 0.04],
  surface: 'tile', seed: 806, detail: false,
  glsl: /* glsl */`
void surface(vec2 uv, inout Surf o) {
  Cell c = ashlar(uv, 3.0, 2.0, 3.0, 0.08, 1.0);
  vec3 hr = hash3(c.id, 2.0);
  float e = roundEdge(c, 0.002);
  float joint = 1.0 - smoothstep(0.0012, 0.0026, e);
  vec2 su = uv + hr.xy;
  float vein = 1.0 - smoothstep(0.0, 0.018, abs(warpFbm(su, 3.0, 0.45, 5, 3.0 + floor(hr.z * 4.0))));
  float vein2 = 1.0 - smoothstep(0.0, 0.01, abs(warpFbm(su, 6.0, 0.3, 4, 9.0)));
  vec4 fs = sparse(uv * 70.0, vec2(70.0), 0.25, 4.0);
  float fossil = (1.0 - smoothstep(0.08, 0.2, fs.x)) * step(0.0, fs.y);
  float cloud = fbmU(uv + hr.yz, 6.0, 4, 0.5, 5.0);
  vec3 sc = mix(${C('#dccfb4')}, ${C('#d3bfa3')}, hr.y);
  sc = mix(sc, ${C('#cfcabd')}, smoothstep(0.7, 1.0, hr.z) * 0.8);
  sc *= 0.95 + 0.06 * cloud;
  sc = mix(sc, ${C('#b49c7c')}, vein * 0.45 + vein2 * 0.2);
  sc = mix(sc, ${C('#efe6d2')}, fossil * 0.4);
  float lane = smoothstep(0.0, 0.6, fbmU(uv, 2.0, 3, 0.5, 6.0));          // duller traffic lanes
  float scratch = smoothstep(0.3, 0.7, fbm(uv * vec2(80.0, 6.0), vec2(80.0, 6.0), 2, 0.5, 7.0));
  o.h = 0.5 - 0.15 * joint + 0.002 * cloud;
  o.col = mix(sc, ${C('#8e826e')}, joint);
  o.rough = mix(0.1 + 0.1 * lane + 0.06 * scratch * lane + 0.03 * fossil, 0.7, joint);
}
`,
};

// Rain-darkened limestone setts: glossy wet crowns, water-filled joints, puddles where the
// bed has sunk. Darkening follows porous-stone absorption (~0.6x albedo).
export const wet_stone = {
  world: 192, normal: 1.0, ao: 0.9, aoRadius: 5, cavity: 0.35, cavRough: 0.0, antiTile: true, macro: [0.08, 0.05],
  surface: 'rock', seed: 807, hRange: 0.7, hMid: 0.65, detail: 'stone', detailStrength: 0.35,
  glsl: /* glsl */`
void surface(vec2 uv, inout Surf o) {
  vec4 st = setts(uv, 12.0, 0.6, 0.035, 0.09, 5.0);
  vec3 hr = hash3(vec2(st.y * 1013.0, 3.0), 9.0);
  float sink = 0.22 * fbmU(uv, 3.0, 4, 0.5, 11.0);
  float bump = fbmU(uv + hr.xy, 30.0, 3, 0.5, 12.0);
  float hS = 0.12 + 0.42 * st.x + 0.04 * bump * st.x + 0.03 * st.w + sink;
  float hJ = 0.06 + sink;
  float h = max(hS, hJ);
  float inJ = 1.0 - smoothstep(0.0, 0.04, hS - hJ);
  float level = 0.06;
  float pud = smoothstep(-0.008, 0.008, level - h);
  vec3 sc = mix(${C('#b2a796')}, ${C('#9c9282')}, hr.y);
  sc = mix(sc, ${C('#857c70')}, smoothstep(0.8, 1.0, hr.x) * 0.8);
  sc *= 0.94 + 0.06 * bump;
  sc *= 0.6;                                                         // soaked
  vec3 jc = ${C('#6a6257')} * 0.6;
  vec3 col = mix(sc, jc, inJ);
  col = mix(col, col * 0.75, pud);
  o.h = max(h, level);
  o.col = col;
  o.rough = mix(mix(0.14 + 0.1 * (1.0 - st.x) + 0.05 * bump, 0.08, inJ), 0.025, pud);
}
`,
};

// Hand-knotted wool rug, one whole rug per uv square: overcast edge, ivory guard with
// saffron dots, indigo main border with madder sawtooth, saffron guard stripe, madder
// field with an indigo lozenge lattice and saffron/ivory hooked motifs, stepped indigo
// medallion. Knot grid quantises the drawing; abrash bands and a worn centre lane.
export const rug = {
  size: 1024, world: 96, normal: 0.8, ao: 0.7, aoRadius: 3, cavity: 0.3, antiTile: false,
  surface: 'cloth', seed: 808, detail: 'grain', detailStrength: 0.3,
  glsl: /* glsl */`
void surface(vec2 uv, inout Surf o) {
  vec2 K = vec2(150.0, 220.0);
  vec2 kuv = (floor(uv * K) + 0.5) / K;
  vec2 p = kuv - 0.5;
  float e = min(0.5 - abs(p.x), 0.5 - abs(p.y));
  float along = abs(p.x) > abs(p.y) ? kuv.y : kuv.x;
  vec3 madder = ${C('#8a2a22')}, indigo = ${C('#24385a')}, ivory = ${C('#d8cbb0')};
  vec3 saffron = ${C('#c29438')}, walnut = ${C('#46301f')};
  vec3 c;
  if (e < 0.012) c = walnut;
  else if (e < 0.034) c = mix(ivory, saffron, step(0.62, abs(fract(along * 40.0) - 0.5) * 2.0 + 0.4 * step(0.02, e - 0.012)));
  else if (e < 0.11) {
    float t = abs(fract(along * 16.0) - 0.5) * 2.0;
    float tooth = step(t, (e - 0.034) / 0.076);
    c = mix(madder, indigo, tooth);
    c = mix(c, ivory, (1.0 - step(0.06, abs(t - (e - 0.034) / 0.076))) * 0.9);
  }
  else if (e < 0.125) c = saffron;
  else {
    float l1 = abs(fract(p.x * 6.0 + p.y * 4.0) - 0.5);
    float l2 = abs(fract(p.x * 6.0 - p.y * 4.0) - 0.5);
    c = madder;
    float lat = 1.0 - step(0.045, min(l1, l2));
    c = mix(c, indigo, lat);
    float cen = (0.5 - l1) + (0.5 - l2);
    c = mix(c, saffron, step(cen, 0.16) * (1.0 - lat));
    c = mix(c, ivory, step(cen, 0.07));
    float md = abs(p.x) / 0.2 + abs(p.y) / 0.28;
    float mdq = floor(md * 8.0) / 8.0;                               // stepped outline
    if (mdq < 1.0) {
      c = mix(indigo, saffron, step(0.88, mdq));
      c = mix(c, ivory, step(mdq, 0.62));
      c = mix(c, madder, step(mdq, 0.38));
      c = mix(c, indigo, step(mdq, 0.12));
    }
  }
  // knots: bump per knot, colour jitter, abrash bands along the warp, worn centre lane
  vec2 kl = fract(uv * K) - 0.5;
  float knot = 1.0 - dot(kl, kl) * 2.0;
  float jit = hash1(floor(uv * K), 3.0);
  float abrash = fbm(vec2(uv.x * 1.0, uv.y * 9.0), vec2(1.0, 9.0), 3, 0.5, 4.0);
  c *= 0.93 + 0.08 * jit;
  c *= 0.95 + 0.1 * abrash;
  float wear = smoothstep(0.15, 0.6, fbmU(uv, 3.0, 3, 0.5, 5.0) + 0.6 * (1.0 - smoothstep(0.05, 0.3, abs(p.x))));
  wear *= step(0.125, e);
  c = mix(c, mix(c, ${C('#a8987c')}, 0.4), wear * 0.3);
  float dust = smoothstep(0.2, 0.8, fbmU(uv, 6.0, 3, 0.5, 6.0));
  c = mix(c, c * vec3(1.05, 1.0, 0.92) + 0.02, dust * 0.25);
  o.h = 0.15 + 0.03 * knot * (1.0 - wear * 0.6) + 0.01 * abrash;
  o.col = c;
  o.rough = 0.93 + 0.04 * jit;
}
`,
};

// Heavy striped awning canvas: twill weave, indigo / cream stripes with a saffron
// pinstripe, sun-fade toward the outer edge (v = 1), grime along the hem, water marks.
export const canvas_stripe = {
  world: 64, normal: 0.8, ao: 0.7, aoRadius: 4, cavity: 0.3, antiTile: false, macro: [0.08, 0.03],
  surface: 'cloth', seed: 809,
  glsl: /* glsl */`
void surface(vec2 uv, inout Surf o) {
  vec2 tw = uv * 96.0;
  float twill = abs(fract((tw.x + floor(tw.y)) * 0.25) - 0.5) * 2.0;
  float thr = sin(fract(tw.y) * PI);
  float s = fract(uv.x * 6.0);
  float stripe = step(0.5, s);
  float pin = 1.0 - smoothstep(0.012, 0.02, min(abs(s - 0.5), min(s, 1.0 - s)));
  float sag = 0.25 * fbmU(uv, 3.0, 3, 0.5, 1.0) + 0.08 * fbmU(uv, 10.0, 2, 0.5, 2.0);
  vec3 ind = mix(${C('#2d4567')}, ${C('#3a557a')}, sat(fbmU(uv, 2.0, 3, 0.5, 3.0) * 0.5 + 0.5));
  vec3 cream = ${C('#d9ceb4')};
  vec3 c = mix(ind, cream, stripe);
  c = mix(c, ${C('#c0913a')}, pin);
  float fade = smoothstep(0.3, 1.0, uv.y);
  c = mix(c, c * 0.75 + vec3(0.13, 0.12, 0.1), fade * 0.35 * (1.0 - stripe * 0.6));
  c *= 0.92 + 0.06 * twill + 0.04 * thr;
  float st = stainField(uv, 3.0, 5.0);
  c *= mix(vec3(1.0), vec3(0.85, 0.82, 0.77), st * 0.35);
  c *= mix(vec3(1.0), vec3(0.8, 0.77, 0.72), (1.0 - smoothstep(0.0, 0.25, uv.y)) * 0.35);
  o.h = sag + 0.015 * twill + 0.01 * thr - 0.02 * pin;
  o.col = c;
  o.rough = 0.9 - 0.04 * thr;
}
`,
};

const LOW = (s) => /* glsl */`
void lowField(vec2 uv, out vec4 a, out vec4 b) { plasterLow(uv, ${s.toFixed(1)}, a, b); }
`;

// Soft whitewash (several thin coats of lime wash) straight over rough masonry: the stones
// read through as soft lumps, brush arcs in the coat, thin spots go warm grey.
export const limewash = {
  hero: true, world: 256, normal: 1.0, ao: 0.8, aoRadius: 6, cavity: 0.3, cavRough: 0.02,
  antiTile: true, macro: [0.07, 0.04], surface: 'plaster', seed: 810,
  lowGlsl: LOW(810),
  glsl: /* glsl */`
void surface(vec2 uv, inout Surf o) {
  vec4 L = LOWA(uv), L2 = LOWB(uv);
  Cell c = ashlar(uv + 0.006 * vec2(L.y, L2.y), 9.0, 3.0, 5.0, 0.45, 3.0);
  float stone = pillow(c.edge - 0.002, 0.02);                      // masonry under the wash
  float bump = fbmU(uv + c.rnd, 8.0, 3, 0.5, 4.0);
  float brush = fbm(uv * vec2(24.0, 6.0) + 0.3 * vec2(L.y, L2.z), vec2(24.0, 6.0), 3, 0.5, 5.0);
  float strk = fbm(uv * vec2(40.0, 3.0), vec2(40.0, 3.0), 3, 0.5, 8.0);       // vertical drip streaks
  float burn = smoothstep(0.1, 0.6, fbmU(uv, 5.0, 3, 0.5, 9.0));
  float grain = fbmU(uv, 90.0, 2, 0.6, 6.0);
  float h = 0.6 * stone + 0.12 * bump + 0.02 * brush + 0.016 * strk + 0.01 * grain + L2.x * 0.5;
  float thin = smoothstep(0.35, 0.75, fbmU(uv, 10.0, 4, 0.5, 7.0) + 0.6 * (1.0 - stone) - 0.3 * L.y);
  vec3 wash = mix(${C('#e2ddd2')}, ${C('#d6d0c2')}, sat(brush * 0.8 + 0.5));
  wash *= 0.965 + 0.07 * strk;
  vec3 under = mix(${C('#c9b99c')}, ${C('#b8a688')}, sat(bump + 0.5));
  vec3 col = mix(wash, under, thin * 0.4);
  col *= 0.975 + 0.03 * grain;
  col *= mix(vec3(1.0), vec3(0.86, 0.84, 0.8), L.z * 0.35);
  col *= mix(vec3(1.0), vec3(0.9, 0.88, 0.85), L.w * 0.3);
  o.h = h;
  o.col = col;
  o.rough = 0.84 + 0.05 * thin + 0.08 * strk - 0.12 * burn;
}
`,
};

// Warm ochre lime plaster: pigmented finish with large feathered losses to render and
// brick, sun-bleached patches and soft damp blooms.
export const ochre_plaster = {
  hero: true, world: 256, normal: 1.0, ao: 0.9, aoRadius: 6, cavity: 0.4, cavRough: 0.04,
  antiTile: true, macro: [0.1, 0.05], surface: 'plaster', seed: 811,
  lowGlsl: LOW(811),
  glsl: /* glsl */`
void surface(vec2 uv, inout Surf o) {
  vec4 L = LOWA(uv), L2 = LOWB(uv);
  float cover = limePlaster(uv, L, L2, ${C('#cc9a5c')}, ${C('#bb874c')}, 0.46, 0.6, 13.0, o);
  float bleach = smoothstep(0.1, 0.8, L2.z);
  o.col = mix(o.col, mix(o.col, ${C('#dcb98a')}, bleach * 0.45), cover);
  float damp = smoothstep(0.2, 0.95, L.z);
  o.col = mix(o.col, o.col * vec3(0.82, 0.76, 0.7), damp * 0.4 * cover);
  float cr = crackNet(uv, 5.0, 0.25, 1.6, 40.0) * smoothstep(0.45, 0.55, o.h);
  o.h -= cr * 0.05; o.col *= 1.0 - cr * 0.08; o.ao = 1.0 - cr * 0.08;
}
`,
};
