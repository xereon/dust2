// Impact decals (RGBA + normal) and the tiling detail normal. Decal uv is centred at
// 0.5; alpha fades to 0 well before the border. worldSize = suggested quad size (units).
import { C } from './util.js';

const HOLE = /* glsl */`
// radial helpers around the centre
vec2 dc(vec2 uv) { return uv - 0.5; }
float radialCracks(vec2 p, float n, float s) {
  float a = atan(p.y, p.x) / TAU + 0.5;
  float k = a * n;
  float jitter = hashf(floor(k), s) - 0.5;
  float line = abs(fract(k + jitter * 0.3 + 0.1 * gnoise(vec2(length(p) * 20.0, floor(k)), vec2(64.0), s)) - 0.5);
  float keep = step(0.45, hashf(floor(k), s + 1.0));
  float len = 0.18 + 0.2 * hashf(floor(k), s + 2.0);
  return (1.0 - smoothstep(0.0, 0.06, line)) * keep * (1.0 - smoothstep(len * 0.6, len, length(p)));
}
`;

function bulletDecal(body, fresh, holeR, craterR, crackAmt, seed, worldSize, metal = false) {
  return {
    size: 256, world: worldSize, worldSize, normal: 1.0, ao: 0.8, aoRadius: 4, cavity: 0.4, clamp: true,
    seed, metal,
    glsl: HOLE + /* glsl */`
void surface(vec2 uv, inout Surf o) {
  vec2 p = dc(uv);
  float r = length(p);
  float rn = r * (1.0 + 0.25 * fbm(uv * 6.0, vec2(6.0), 4, 0.5, 1.0));
  float hole = 1.0 - smoothstep(${holeR.toFixed(3)} * 0.8, ${holeR.toFixed(3)}, rn);
  float crater = 1.0 - smoothstep(${(craterR * 0.5).toFixed(3)}, ${craterR.toFixed(3)}, rn);
  float cracks = radialCracks(p, 14.0, 3.0) * ${crackAmt.toFixed(2)};
  float chips = smoothstep(0.35, 0.45, fbmU(uv, 12.0, 3, 0.5, 4.0)) * (1.0 - smoothstep(${craterR.toFixed(3)}, ${(craterR * 1.5).toFixed(3)}, rn));
  float dust = (1.0 - smoothstep(${(craterR * 0.8).toFixed(3)}, ${(craterR * 2.2).toFixed(3)}, rn)) * (0.5 + 0.5 * fbmU(uv, 10.0, 3, 0.5, 5.0));
  o.h = -0.6 * crater * (1.0 - r / ${craterR.toFixed(3)}) - 1.5 * hole - 0.15 * cracks - 0.1 * chips;
  vec3 c = mix(${C(body)}, ${C(fresh)}, crater * 0.8 + chips * 0.5);
  c = mix(c, ${C('#1c1814')}, hole);
  c *= 1.0 - 0.5 * cracks;
  o.col = c;
  o.alpha = sat(max(max(crater, hole), max(cracks, chips * 0.8)) + dust * 0.35);
  o.rough = 0.9;
  o.metal = ${metal ? '(1.0 - hole) * crater' : '0.0'};
}
`,
  };
}

export const DECALS = {
  bullet_concrete: bulletDecal('#8f877a', '#c9c1b2', 0.035, 0.12, 1.0, 701, 4),
  bullet_plaster: bulletDecal('#a0907a', '#ece6da', 0.03, 0.16, 0.6, 702, 5),
  bullet_metal: bulletDecal('#5c5e5e', '#a9abab', 0.03, 0.08, 0.0, 704, 3, true),
  bullet_wood: {
    size: 256, world: 4, worldSize: 4, normal: 1.0, ao: 0.8, cavity: 0.4, clamp: true, seed: 703,
    glsl: HOLE + /* glsl */`
void surface(vec2 uv, inout Surf o) {
  vec2 p = dc(uv);
  vec2 q = p * vec2(1.6, 0.7);                    // splinters run along the (vertical) grain
  float r = length(q);
  float hole = 1.0 - smoothstep(0.03, 0.045, length(p * vec2(1.2, 1.0)));
  float spl = fbm(vec2(p.x * 40.0, p.y * 4.0) + 3.0, vec2(64.0, 8.0), 3, 0.5, 2.0);
  float splinter = (1.0 - smoothstep(0.08, 0.2, r + 0.05 * spl)) * smoothstep(-0.2, 0.3, spl);
  float torn = 1.0 - smoothstep(0.05, 0.12, r);
  o.h = -1.4 * hole - 0.3 * torn + 0.15 * splinter;
  vec3 c = mix(${C('#8a6a4a')}, ${C('#d0b088')}, max(splinter, torn * 0.7));
  c = mix(c, ${C('#1e1610')}, hole);
  o.col = c;
  o.alpha = sat(max(hole, max(splinter, torn)));
  o.rough = 0.85;
}
`,
  },
  bullet_sand: {
    size: 256, world: 6, worldSize: 6, normal: 1.0, ao: 0.8, cavity: 0.3, clamp: true, seed: 705,
    glsl: HOLE + /* glsl */`
void surface(vec2 uv, inout Surf o) {
  vec2 p = dc(uv);
  float r = length(p) * (1.0 + 0.3 * fbm(uv * 5.0, vec2(5.0), 4, 0.5, 1.0));
  float pit = 1.0 - smoothstep(0.02, 0.12, r);
  float rim = smoothstep(0.08, 0.14, r) * (1.0 - smoothstep(0.14, 0.24, r));
  float spray = step(0.5, fbmU(uv, 30.0, 2, 0.5, 2.0)) * (1.0 - smoothstep(0.1, 0.35, r));
  o.h = -0.8 * pit + 0.2 * rim;
  o.col = mix(${C('#c3ad88')}, ${C('#a08c6c')}, pit);
  o.alpha = sat(pit + rim * 0.6 + spray * 0.4);
  o.rough = 0.95;
}
`,
  },
  bullet_glass: {
    size: 256, world: 8, worldSize: 8, normal: 0.6, ao: 0.0, cavity: 0.0, clamp: true, seed: 706,
    glsl: HOLE + /* glsl */`
void surface(vec2 uv, inout Surf o) {
  vec2 p = dc(uv);
  float r = length(p);
  float hole = 1.0 - smoothstep(0.02, 0.03, r);
  float rad = radialCracks(p, 22.0, 3.0);
  float ring = 0.0;
  for (int i = 0; i < 3; i++) {
    float rr = 0.06 + 0.05 * float(i) + 0.01 * gnoise(p * 8.0 + float(i), vec2(8.0), 4.0);
    ring = max(ring, (1.0 - smoothstep(0.0, 0.004, abs(r - rr))) * step(0.4, hashf(floor((atan(p.y, p.x) + 3.2) * 3.0), float(i))));
  }
  float frost = 1.0 - smoothstep(0.02, 0.06, r);
  float crack = max(rad, ring);
  o.h = -0.2 * crack;
  o.col = mix(${C('#e4ecea')}, ${C('#202624')}, hole);
  o.alpha = sat(max(hole, max(crack * 0.9, frost * 0.7)));
  o.rough = 0.3;
}
`,
  },
  blood: {
    size: 256, world: 24, worldSize: 24, normal: 0.5, ao: 0.0, cavity: 0.0, clamp: true, seed: 707,
    glsl: /* glsl */`
void surface(vec2 uv, inout Surf o) {
  vec2 p = uv - 0.5;
  float r = length(p) * (1.0 + 0.4 * fbm(uv * 4.0, vec2(4.0), 4, 0.5, 1.0));
  float main = 1.0 - smoothstep(0.14, 0.17, r);
  vec4 sp = sparse(uv * 14.0, vec2(14.0), 0.5, 2.0);
  float drops = (1.0 - smoothstep(0.08, 0.16, sp.x * (0.6 + sp.y))) * step(0.0, sp.y) * (1.0 - smoothstep(0.2, 0.45, length(p)));
  float a = max(main, drops);
  float thick = main * (1.0 - smoothstep(0.0, 0.15, r));
  o.h = 0.3 * a + 0.2 * thick;
  o.col = mix(${C('#6e0d0a')}, ${C('#3e0604')}, thick);
  o.alpha = a;
  o.rough = 0.25;
}
`,
  },
  scorch: {
    size: 256, world: 64, worldSize: 64, normal: 0.3, ao: 0.0, cavity: 0.0, clamp: true, seed: 708,
    glsl: /* glsl */`
void surface(vec2 uv, inout Surf o) {
  vec2 p = uv - 0.5;
  float n = fbm(uv * 5.0, vec2(5.0), 5, 0.55, 1.0);
  float r = length(p) * (1.0 + 0.5 * n);
  float soot = 1.0 - smoothstep(0.05, 0.42, r);
  float streak = 0.5 + 0.5 * sin(atan(p.y, p.x) * 11.0 + 3.0 * n);
  o.h = 0.0;
  o.col = mix(${C('#2a2520')}, ${C('#141210')}, soot);
  o.alpha = sat(soot * (0.75 + 0.25 * streak) * 1.2);
  o.rough = 0.95;
}
`,
  },
};


// ---- grime & wear decals for the map to scatter (alpha-blended quads; see decalInfo) -----
// place: 'wall' (vertical, uv v=1 up), 'floor', 'any'. All designs are original.
const GRIME = {
  // Tide-marked water stain running down from a ledge / pipe outlet (top edge of the quad).
  water_stain: {
    size: 512, world: 96, worldSize: 96, place: 'wall', normal: 0.4, ao: 0.0, cavity: 0.0, clamp: true, seed: 721,
    glsl: /* glsl */`
void surface(vec2 uv, inout Surf o) {
  float x = uv.x - 0.5, y = 1.0 - uv.y;                       // y = distance down from the source
  float wob = 0.06 * fbm(vec2(uv.x * 3.0, uv.y * 2.0), vec2(3.0, 2.0), 4, 0.5, 1.0);
  float width = 0.1 + 0.22 * smoothstep(0.0, 0.8, y) + wob;
  float fing = fbm(vec2(uv.x * 14.0, uv.y * 3.0), vec2(14.0, 3.0), 3, 0.5, 2.0);
  float body = 1.0 - smoothstep(width * 0.6, width, abs(x + 0.04 * fing));
  float len = 0.75 + 0.2 * fing;
  body *= 1.0 - smoothstep(len - 0.25, len, y);
  body *= smoothstep(0.0, 0.05, y) * smoothstep(0.0, 0.08, uv.x) * smoothstep(0.0, 0.08, 1.0 - uv.x);
  float streak = smoothstep(0.1, 0.6, fbm(vec2(uv.x * 40.0, uv.y * 4.0), vec2(40.0, 4.0), 3, 0.5, 3.0));
  float a = body * (0.55 + 0.45 * streak);
  // tide line: darker rim where evaporating water left its minerals
  float rim = body * (1.0 - smoothstep(0.0, 0.3, body)) * 0.6 + (1.0 - smoothstep(0.0, 0.05, abs(y - len + 0.22))) * body * 0.5;
  o.col = mix(${C('#7a705f')}, ${C('#5e554a')}, sat(rim + 0.3 * streak));
  o.alpha = sat(a * 0.6 + rim * 0.25);
  o.h = -0.02 * rim;
  o.rough = 0.86;
}
`,
  },
  // Soot plume rising above a doorway, lamp niche or brazier (bottom edge = source).
  soot: {
    size: 512, world: 80, worldSize: 80, place: 'wall', normal: 0.2, ao: 0.0, cavity: 0.0, clamp: true, seed: 722,
    glsl: /* glsl */`
void surface(vec2 uv, inout Surf o) {
  float y = uv.y, x = uv.x - 0.5;
  float n = fbm(uv * vec2(4.0, 3.0), vec2(4.0, 3.0), 5, 0.55, 1.0);
  float width = 0.08 + 0.34 * pow(y, 0.7) + 0.08 * n;
  float plume = 1.0 - smoothstep(width * 0.3, width, abs(x + 0.06 * n * y));
  plume *= smoothstep(0.02, 0.12, y) * (1.0 - smoothstep(0.65, 0.97, y + 0.15 * n));
  float core = plume * (1.0 - smoothstep(0.0, 0.5, y));
  float lick = smoothstep(0.2, 0.7, fbm(vec2(uv.x * 9.0, uv.y * 2.0), vec2(9.0, 2.0), 3, 0.5, 2.0));
  o.col = mix(${C('#3a332c')}, ${C('#1b1814')}, core);
  o.alpha = sat(plume * (0.45 + 0.35 * lick) + core * 0.4);
  o.h = 0.0;
  o.rough = 0.95;
}
`,
  },
  // Branching settlement crack through render, with spalled lips.
  crack: {
    size: 512, world: 48, worldSize: 48, place: 'wall', normal: 1.2, ao: 0.8, aoRadius: 4, cavity: 0.3, clamp: true, seed: 723,
    glsl: /* glsl */`
float crackLine(vec2 p, float s) {
  // main crack meanders vertically; branches leave it at random heights
  float cx = 0.5 + 0.12 * fbm(vec2(p.y * 3.0, 0.5), vec2(3.0, 1.0), 4, 0.55, s);
  float d = abs(p.x - cx);
  for (int i = 0; i < 4; i++) {
    float fi = float(i);
    float y0 = 0.2 + 0.18 * fi + 0.06 * hashf(fi, s + 1.0);
    float dir = hashf(fi, s + 2.0) > 0.5 ? 1.0 : -1.0;
    float t = (p.x - cx) * dir;
    float by = y0 + t * (0.6 + 0.5 * hashf(fi, s + 3.0)) + 0.03 * fbm(vec2(t * 8.0, fi), vec2(8.0, 4.0), 3, 0.5, s + 4.0);
    float len = 0.12 + 0.18 * hashf(fi, s + 5.0);
    float b = abs(p.y - by) + max(-t, 0.0) * 4.0 + max(t - len, 0.0) * 4.0;
    d = min(d, b * 1.4);
  }
  return d;
}
void surface(vec2 uv, inout Surf o) {
  float d = crackLine(uv, 1.0);
  float taper = smoothstep(0.0, 0.15, uv.y) * smoothstep(0.0, 0.15, 1.0 - uv.y);
  float w = 0.004 + 0.004 * taper;
  float crack = (1.0 - smoothstep(w * 0.4, w, d)) * taper;
  float spall = (1.0 - smoothstep(w, w * 4.0 + 0.012 * fbmU(uv, 20.0, 3, 0.5, 2.0), d)) * taper;
  float lip = spall * smoothstep(0.3, 0.6, fbmU(uv, 16.0, 3, 0.5, 3.0) + 0.3);
  o.h = -0.6 * crack - 0.12 * lip;
  o.col = mix(${C('#b8ab95')}, ${C('#2a241e')}, crack);
  o.col = mix(o.col, ${C('#d2c6b0')}, lip * (1.0 - crack) * 0.6);
  o.alpha = sat(crack + lip * 0.8 + spall * 0.15);
  o.rough = 0.92;
}
`,
  },
  // Oil / grease spot on paving (floor).
  oil_spot: {
    size: 256, world: 40, worldSize: 40, place: 'floor', normal: 0.3, ao: 0.0, cavity: 0.0, clamp: true, seed: 724,
    glsl: /* glsl */`
void surface(vec2 uv, inout Surf o) {
  vec2 p = uv - 0.5;
  float n = fbm(uv * 4.0, vec2(4.0), 5, 0.55, 1.0);
  float r = length(p * vec2(1.0, 1.3)) * (1.0 + 0.6 * n);
  float main = 1.0 - smoothstep(0.12, 0.3, r);
  vec4 sp = sparse(uv * 10.0, vec2(10.0), 0.5, 2.0);
  float drops = (1.0 - smoothstep(0.08, 0.2, sp.x * (0.7 + sp.y))) * step(0.0, sp.y) * (1.0 - smoothstep(0.25, 0.45, length(p)));
  float a = max(main, drops * 0.8);
  float fresh = main * (1.0 - smoothstep(0.0, 0.18, r));
  o.col = mix(${C('#3d362e')}, ${C('#16130f')}, fresh);
  o.alpha = sat(a * (0.6 + 0.3 * fresh));
  o.h = 0.0;
  o.rough = mix(0.6, 0.28, fresh);             // tacky film reads glossy under SSR
}
`,
  },
  // Dusty olive moss / lichen for the shaded, damp foot of a north wall.
  moss: {
    size: 512, world: 64, worldSize: 64, place: 'any', normal: 1.0, ao: 0.6, aoRadius: 4, cavity: 0.3, clamp: true, seed: 725,
    glsl: /* glsl */`
void surface(vec2 uv, inout Surf o) {
  vec2 p = uv - 0.5;
  float n = fbm(uv * 5.0, vec2(5.0), 5, 0.55, 1.0);
  float edge = 1.0 - smoothstep(0.18, 0.46, length(p) * (1.0 + 0.7 * n));
  float clump = fbmU(uv, 24.0, 4, 0.55, 2.0);
  vec4 cu = sparse(uv * 40.0, vec2(40.0), 0.8, 3.0);
  float tuft = pillow(0.45 - cu.x, 0.3) * step(0.0, cu.y);
  float cover = edge * smoothstep(-0.2, 0.25, clump + 0.3 * edge);
  o.h = cover * (0.3 + 0.4 * tuft + 0.1 * clump);
  vec3 c = mix(${C('#5a5f38')}, ${C('#7b7a4a')}, sat(clump + 0.5));
  c = mix(c, ${C('#9a9468')}, smoothstep(0.3, 0.8, tuft) * 0.4);          // dry tips
  c = mix(c, ${C('#3f4229')}, (1.0 - tuft) * 0.4);
  o.col = c;
  o.alpha = sat(cover * 1.3);
  o.rough = 0.95;
}
`,
  },
};

// Two original posters (no text: glyph-like strokes only), drawn on the bake canvas, then
// aged in the shader: sun fade, paste wrinkles, torn corners, water tide.
function posterCanvas(design) {
  return (ctx, S) => {
    const X = (v) => v * S;
    ctx.clearRect(0, 0, S, S);
    const x0 = X(0.16), y0 = X(0.04), w = X(0.68), h = X(0.92);
    ctx.save();
    ctx.beginPath(); ctx.rect(x0, y0, w, h); ctx.clip();
    const glyphRow = (x, y, len, sz, col) => {
      ctx.fillStyle = col;
      let cx = x;
      let s = Math.floor(x * 7 + y * 13);
      const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
      while (cx < x + len) {
        const gw = sz * (0.4 + r() * 0.9);
        ctx.beginPath();
        ctx.roundRect(cx, y + sz * (r() * 0.3), gw, sz * (0.25 + r() * 0.5), sz * 0.15);
        ctx.fill();
        if (r() > 0.6) { ctx.beginPath(); ctx.arc(cx + gw * 0.5, y - sz * 0.35, sz * 0.12, 0, Math.PI * 2); ctx.fill(); }
        cx += gw + sz * (r() > 0.8 ? 0.8 : 0.18);
      }
    };
    if (design === 'a') {
      // market-festival bill: ochre ground, red sun disc over a stylised date palm and dunes
      ctx.fillStyle = '#e0b45c'; ctx.fillRect(x0, y0, w, h);
      ctx.fillStyle = '#b8402c'; ctx.beginPath(); ctx.arc(x0 + w * 0.5, y0 + h * 0.34, w * 0.27, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#2f5d62';
      ctx.beginPath(); ctx.moveTo(x0, y0 + h * 0.62);
      ctx.bezierCurveTo(x0 + w * 0.3, y0 + h * 0.5, x0 + w * 0.6, y0 + h * 0.7, x0 + w, y0 + h * 0.56);
      ctx.lineTo(x0 + w, y0 + h * 0.72); ctx.lineTo(x0, y0 + h * 0.72); ctx.fill();
      ctx.fillStyle = '#1f2b2a';
      ctx.fillRect(x0 + w * 0.47, y0 + h * 0.3, w * 0.05, h * 0.36);
      for (let k = 0; k < 7; k++) {
        const a = -Math.PI * 0.95 + k * Math.PI * 0.32 / 1.1;
        ctx.save(); ctx.translate(x0 + w * 0.495, y0 + h * 0.3); ctx.rotate(a);
        ctx.beginPath(); ctx.ellipse(w * 0.14, 0, w * 0.15, w * 0.03, 0.15, 0, Math.PI * 2); ctx.fill(); ctx.restore();
      }
      ctx.fillStyle = '#f2e3c2'; ctx.fillRect(x0, y0 + h * 0.72, w, h * 0.28);
      glyphRow(x0 + w * 0.1, y0 + h * 0.78, w * 0.8, w * 0.07, '#7a2a1e');
      glyphRow(x0 + w * 0.18, y0 + h * 0.87, w * 0.64, w * 0.045, '#2f5d62');
      ctx.strokeStyle = '#7a2a1e'; ctx.lineWidth = X(0.008); ctx.strokeRect(x0 + X(0.015), y0 + X(0.015), w - X(0.03), h - X(0.03));
    } else {
      // geometric eight-point star rosette on indigo, ivory band of glyph strokes
      ctx.fillStyle = '#2a3e66'; ctx.fillRect(x0, y0, w, h);
      const cx = x0 + w * 0.5, cy = y0 + h * 0.38, R = w * 0.36;
      const star = (r, col) => {
        ctx.fillStyle = col;
        for (const rot of [0, Math.PI / 4]) { ctx.save(); ctx.translate(cx, cy); ctx.rotate(rot); ctx.fillRect(-r * 0.7, -r * 0.7, r * 1.4, r * 1.4); ctx.restore(); }
      };
      star(R, '#d9a441'); star(R * 0.78, '#2a3e66'); star(R * 0.62, '#e8dcc0'); star(R * 0.4, '#b8402c');
      ctx.fillStyle = '#2a3e66'; ctx.beginPath(); ctx.arc(cx, cy, R * 0.16, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#e8dcc0'; ctx.fillRect(x0, y0 + h * 0.74, w, h * 0.17);
      glyphRow(x0 + w * 0.08, y0 + h * 0.79, w * 0.84, w * 0.06, '#2a3e66');
      glyphRow(x0 + w * 0.25, y0 + h * 0.94, w * 0.5, w * 0.035, '#d9a441');
      for (let k = 0; k < 12; k++) { ctx.fillStyle = k % 2 ? '#d9a441' : '#b8402c'; ctx.fillRect(x0 + (k / 12) * w, y0 + h * 0.7, w / 12, h * 0.025); }
    }
    ctx.restore();
  };
}
const POSTER_GLSL = /* glsl */`
void surface(vec2 uv, inout Surf o) {
  vec4 ink = texture(uCanvas, uv);
  // paper outline (matches the canvas rect) with torn, ragged corners
  vec2 q = (uv - vec2(0.5)) / vec2(0.34, 0.46);
  float rag = 0.008 * fbmU(uv, 40.0, 3, 0.5, 1.0);
  float inside = (1.0 - smoothstep(0.985 + rag, 1.0 + rag, abs(q.x))) * (1.0 - smoothstep(0.985 + rag, 1.0 + rag, abs(q.y)));
  float tear = smoothstep(1.7, 1.74, abs(q.x) + abs(q.y) + 0.12 * fbmU(uv, 12.0, 3, 0.5, 2.0) + 0.25 * hashf(floor(uv.x * 2.0) + floor(uv.y * 2.0) * 2.0, 3.0));
  float paper = inside * (1.0 - tear);
  float wr = fbm(uv * vec2(3.0, 9.0), vec2(3.0, 9.0), 3, 0.5, 4.0);       // paste wrinkles
  float fade = 0.35 + 0.3 * smoothstep(0.2, 1.0, uv.y);                   // sun-bleached toward the top
  vec3 c = mix(${C('#e6dcc6')}, ink.rgb * ink.rgb, ink.a);                 // canvas sRGB -> ~linear
  c = mix(c, ${C('#e4d8bf')}, fade * 0.55);
  float tide = smoothstep(0.25, 0.75, fbmU(uv, 3.0, 4, 0.5, 5.0)) * (1.0 - smoothstep(0.0, 0.5, uv.y));
  c *= mix(vec3(1.0), vec3(0.78, 0.72, 0.62), tide * 0.6);
  c *= 0.94 + 0.08 * wr;
  float scuff = smoothstep(0.6, 0.8, fbmU(uv, 24.0, 3, 0.5, 6.0));
  c = mix(c, ${C('#d8ccb4')}, scuff * 0.5);                                // paper fibres showing
  o.h = 0.05 * paper + 0.03 * wr * paper;
  o.col = c;
  o.alpha = paper;
  o.rough = 0.85;
}
`;
GRIME.poster_a = { size: 512, world: 48, worldSize: 48, place: 'wall', aspect: 0.74, normal: 0.6, ao: 0.4, cavity: 0.2, clamp: true, seed: 726, canvas: posterCanvas('a'), glsl: POSTER_GLSL };
GRIME.poster_b = { size: 512, world: 48, worldSize: 48, place: 'wall', aspect: 0.74, normal: 0.6, ao: 0.4, cavity: 0.2, clamp: true, seed: 727, canvas: posterCanvas('b'), glsl: POSTER_GLSL };
Object.assign(DECALS, GRIME);

export const DETAIL = {
  size: 256, world: 16, normal: 1.0, ao: 0.0, cavity: 0.0, seed: 5,
  glsl: /* glsl */`
void surface(vec2 uv, inout Surf o) {
  o.h = 0.03 * fbmU(uv, 16.0, 4, 0.55, 1.0) + 0.012 * fbmU(uv, 64.0, 2, 0.5, 2.0);
}
`,
};

// Micro detail normals (tiling, 512²) blended over the base normal near the camera so
// surfaces hold up at 50u: TextureLib picks one per surface family (def.detail overrides).
export const DETAILS = {
  // lime plaster / render / concrete: sand grain, trowel micro-ridges, pinholes
  detail_grain: {
    size: 512, world: 16, normal: 1.0, ao: 0.0, cavity: 0.0, seed: 6, albedoInAlpha: true,
    glsl: /* glsl */`
void surface(vec2 uv, inout Surf o) {
  float g = fbmU(uv, 64.0, 3, 0.6, 1.0);
  float gr = gnU(uv, 160.0, 2.0);
  float tro = fbm(uv * vec2(6.0, 40.0), vec2(6.0, 40.0), 2, 0.5, 3.0);
  vec4 ph = sparse(uv * 48.0, vec2(48.0), 0.35, 4.0);
  float pin = (1.0 - smoothstep(0.05, 0.16, ph.x)) * step(0.0, ph.y);
  o.h = 0.012 * g + 0.006 * gr + 0.006 * tro - 0.02 * pin;
  // close-range albedo (normal-map alpha, 0.5 = neutral): sand grain, lime specks, pinholes
  float sp = smoothstep(0.45, 0.8, gnU(uv, 220.0, 5.0));
  o.col = vec3(clamp(0.5 + 0.2 * g + 0.12 * gr + 0.12 * sp - 0.28 * pin, 0.0, 1.0));
}
`,
  },
  // stone: pitting, crystalline grain, faint tooling
  detail_stone: {
    size: 512, world: 24, normal: 1.0, ao: 0.0, cavity: 0.0, seed: 7, albedoInAlpha: true,
    glsl: /* glsl */`
void surface(vec2 uv, inout Surf o) {
  float g = fbmU(uv, 48.0, 4, 0.6, 1.0);
  vec4 pt = sparse(uv * 36.0, vec2(36.0), 0.5, 2.0);
  float pit = (1.0 - smoothstep(0.05, 0.3 * (0.6 + pt.y), pt.x)) * step(0.0, pt.y);
  vec2 w = worleyF1(uv * 90.0, vec2(90.0), 0.9, 3.0);
  o.h = 0.02 * g - 0.05 * pit + 0.005 * w.x;
  // close-range albedo: crystalline grain, darker pits, faint shell flecks
  float fl = smoothstep(0.55, 0.85, gnU(uv, 140.0, 6.0));
  o.col = vec3(clamp(0.5 + 0.22 * g + 0.15 * (w.x - 0.4) + 0.1 * fl - 0.3 * pit, 0.0, 1.0));
}
`,
  },
  // ~1 m relief for masonry, render and paving: hand-laid undulation, slab settlement,
  // trowel waves. 512u tile (about 10 m), features ~50u; sampled rotated against the base.
  detail_mid: {
    size: 512, world: 512, normal: 5.0, ao: 0.0, cavity: 0.0, seed: 9,
    glsl: /* glsl */`
void surface(vec2 uv, inout Surf o) {
  float a = fbmU(uv, 10.0, 4, 0.5, 1.0);
  float b = warpFbm(uv, 6.0, 0.25, 3, 2.0);
  float wave = fbm(uv * vec2(4.0, 22.0), vec2(4.0, 22.0), 2, 0.5, 3.0);
  o.h = 7.0 * a + 5.0 * b + 1.5 * wave;
}
`,
  },
  // wood: fibres along u, pores, raised grain
  detail_fibre: {
    size: 512, world: 24, normal: 1.0, ao: 0.0, cavity: 0.0, seed: 8, albedoInAlpha: true,
    glsl: /* glsl */`
void surface(vec2 uv, inout Surf o) {
  float f = fbm(uv * vec2(6.0, 160.0), vec2(6.0, 160.0), 3, 0.55, 1.0);
  vec4 po = sparse(uv * vec2(24.0, 96.0), vec2(24.0, 96.0), 0.4, 2.0);
  float pore = (1.0 - smoothstep(0.05, 0.25, length(po.zw * vec2(0.25, 1.0)))) * step(0.0, po.y);
  o.h = 0.012 * f - 0.02 * pore + 0.004 * gnU(uv, 128.0, 3.0);
  o.col = vec3(clamp(0.5 + 0.18 * f - 0.22 * pore, 0.0, 1.0));
}
`,
  },
};
