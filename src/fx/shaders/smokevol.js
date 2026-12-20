// Lit volumetric smoke: half-resolution raymarch through the flood-filled voxel field
// (one 3D texture slab per volume) + depth-aware full-resolution upsample.
//
// Volume texel (RGBA8, trilinear): R occupancy, G path distance / MAXDIST (drives the
// reveal front and dissipation order), B sun transmittance (voxel self-shadow x world
// shadow, CPU), A sky visibility (CPU). Detail: a tiling 3D noise (R billows, G fine
// worley, B fbm) advected by a tiling curl field. Output: rgb in-scattered radiance
// (linear HDR), a = transmittance.

export const VOL_N = 7;   // volume slots (5 grenades + 2 fire columns)

export const FS_VERT = /* glsl */`
varying vec2 vUv;
void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

export const MARCH_FRAG = /* glsl */`
precision highp float;
precision highp sampler3D;
#define NV ${VOL_N}
uniform sampler3D tVol;
uniform sampler3D tNoise;
uniform sampler3D tCurl;
uniform sampler2D tDepth;
uniform float uHasDepth;
uniform vec2 uNearFar;
uniform mat4 uProjInv;
uniform mat4 uCamWorld;
uniform vec2 uRes;              // march target size (px)
uniform vec3 uVolDim;           // GX, GY, total depth (cells)
uniform float uCell;
uniform float uMaxDist;
uniform vec4 uVO[NV];           // origin.xyz, slab z0 (cells) ; w < 0 = inactive
uniform vec4 uVB0[NV];          // aabb min.xyz, age (s)
uniform vec4 uVB1[NV];          // aabb max.xyz, maxD
uniform vec4 uVK[NV];           // kind (0 grenade, 1 fire column), density scale, light fade, hold
uniform vec3 uAmbUp[NV];
uniform vec3 uAmbDn[NV];
uniform vec4 uBlast[4];
uniform vec4 uCutA[8];
uniform vec4 uCutB[8];
uniform vec3 uSunDir;
uniform vec3 uSunCol;
uniform vec3 uAlbedo;
uniform float uTime;
uniform float uFrame;
uniform float uSteps;
uniform float uSigma;           // extinction per unit at density 1
uniform float uDetail;          // 0 = no noise fetches (medium), 1 = full
uniform float uLocalShadow;     // fine sun self-shadow sample
uniform vec4 uFog;              // rgb, exp2 density
uniform float uDebug;
uniform vec3 uWindOff;          // wind advection of the noise (u, wrapped to the noise period)
uniform vec3 uWindDir;          // xz wind direction, y = rim lean amount (0 = off)
uniform float uErodeAnim;       // animated edge erosion (0 = round-5 static erosion)
uniform vec3 uWarm;             // lit-side tint (1,1,1 = neutral)
float gDbg;
varying vec2 vUv;

const float PI = 3.14159265;

float linDepth(float d) {
  float n = uNearFar.x, f = uNearFar.y;
  return 2.0 * n * f / (f + n - (d * 2.0 - 1.0) * (f - n));
}
float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
float hg(float c, float g) { float g2 = g * g; return (1.0 - g2) / (4.0 * PI * pow(max(1e-4, 1.0 + g2 - 2.0 * g * c), 1.5)); }

int gMask;           // cuts that can touch this ray
vec3 gWarp;          // per-sample curl offset (reused by the shadow sample)

// Bullet tunnels (must match SmokeSystem.carveFactor)
float carve(vec3 p) {
  float k = 1.0;
  for (int i = 0; i < 8; i++) {
    if ((gMask & (1 << i)) == 0) continue;
    float age = uTime - uCutA[i].w;
    vec3 a = uCutA[i].xyz, ab = uCutB[i].xyz - a;
    float t = clamp(dot(p - a, ab) / max(dot(ab, ab), 1e-3), 0.0, 1.0);
    float d = length(a + ab * t - p);
    float r = 7.0 + 16.0 * smoothstep(0.0, 0.25, age);
    float open = 1.0 - smoothstep(0.35, 2.2, age);
    k *= 1.0 - open * (1.0 - smoothstep(r * 0.45, r, d));
  }
  return k;
}

// HE blasts: push the smoke outward into a torn shell and thin it (matches blastFactor)
vec3 blastWarp(vec3 p, out float thin) {
  thin = 1.0;
  vec3 q = p;
  for (int i = 0; i < 4; i++) {
    float bt = uTime - uBlast[i].w;
    if (bt <= 0.0 || bt >= 5.0) continue;
    vec3 d = p - uBlast[i].xyz;
    float dl = length(d);
    float infl = 1.0 - smoothstep(50.0, 230.0, dl);
    float rec = 1.0 - smoothstep(1.2, 5.0, bt);
    q -= (d / max(dl, 1.0)) * infl * (1.0 - exp(-bt * 7.0)) * 90.0 * rec;
    thin *= 1.0 - infl * 0.92 * rec;
  }
  return q;
}

// Base density of one volume (no detail). tex = texel (lighting), e = rim coordinate (0 core .. 1 edge).
float volDensity(int i, vec3 p, out vec4 tex, out float e) {
  tex = vec4(0.0); e = 1.0;
  vec4 O = uVO[i];
  vec3 lc = (p - O.xyz) / uCell;
  vec3 uvw = vec3(lc.x / uVolDim.x, lc.y / uVolDim.y, (O.w + 1.0 + lc.z) / uVolDim.z);
  tex = texture(tVol, uvw);
  if (tex.r < 0.004) return 0.0;
  float age = uVB0[i].w, maxD = uVB1[i].w, hold = uVK[i].w;
  float d = tex.g * uMaxDist;
  e = d / maxD;
  float rev = 0.05 + 0.8 * pow(d / 200.0, 1.2);
  float fade = hold + (uVK[i].x > 0.5 ? min(1.0, e) : 1.0 - min(1.0, e)) * 1.4;
  float w = smoothstep(rev - 0.15, rev + 0.45, age) * (1.0 - smoothstep(fade, fade + 1.8, age));
  return tex.r * w;
}

// Full density at q: voxel field -> big lobes (rim noise) -> fine erosion. Fills the
// lighting inputs when wantLight.
float density(vec3 q, bool wantLight, out vec4 light, out vec3 ambU, out vec3 ambD, out float fire) {
  float den = 0.0, e = 0.0, ageMin = 99.0, dsc = 0.0, hg = 0.0;
  light = vec4(0.0); ambU = vec3(0.0); ambD = vec3(0.0); fire = 0.0;
  for (int i = 0; i < NV; i++) {
    if (uVO[i].w < 0.0) continue;
    if (any(lessThan(q, uVB0[i].xyz)) || any(greaterThan(q, uVB1[i].xyz))) continue;
    vec4 tx; float ei;
    float d = volDensity(i, q, tx, ei);
    if (d <= 0.0) continue;
    if (uWindDir.y > 0.0) {
      // drift: the downwind shell stays fuller, the upwind side is stripped thinner
      vec3 c = (uVB0[i].xyz + uVB1[i].xyz) * 0.5, h = max((uVB1[i].xyz - uVB0[i].xyz) * 0.5, vec3(1.0));
      float side = clamp(dot((q.xz - c.xz) / h.xz, uWindDir.xz), -1.0, 1.0);
      ei = max(0.0, ei - side * uWindDir.y * smoothstep(0.3, 0.9, ei));
    }
    den += d; e += ei * d; dsc += uVK[i].y * d; hg += (q.y - uVO[i].y - uCell) * d;
    ageMin = min(ageMin, uVB0[i].w);
    if (wantLight) {
      light += vec4(tx.b, tx.a, uVK[i].z, 0.0) * d;
      ambU += uAmbUp[i] * d; ambD += uAmbDn[i] * d;
      fire += step(0.5, uVK[i].x) * d;
    }
  }
  if (den <= 0.002) return 0.0;
  float inv = 1.0 / den;
  e *= inv; dsc *= inv; hg *= inv;
  if (wantLight) { light *= inv; ambU *= inv; ambD *= inv; fire *= inv; }
  den = min(den, 1.0);
  if (uDetail > 0.5) {
    float rise = fire > 0.5 ? uTime * 0.09 : uTime * 0.005;
    // noise lives in wind-advected space: billows and wisps drift through the cloud downwind
    vec3 qa = q - uWindOff * (1.0 - fire);
    vec3 cw = texture(tCurl, qa * (1.0 / 520.0) + vec3(0.0, -rise * 0.3, uTime * (0.003 + 0.012 * uErodeAnim))).rgb * 2.0 - 1.0;
    gWarp = cw * (0.05 + 0.04 * smoothstep(0.0, 2.5, ageMin));
    // big lobes: the outer ~45% of the cloud is carved by low-frequency billows
    vec4 nb = texture(tNoise, qa * (1.0 / 300.0) + gWarp + vec3(0.0, -rise, 0.0));
    float big = smoothstep(0.2, 0.8, nb.r * 0.75 + nb.b * 0.25);
    float young = 1.0 - smoothstep(0.4, 2.5, ageMin);
    // ground creep: the base keeps spreading outward as a low skirt while the dome settles
    float creep = smoothstep(0.5, 5.0, ageMin) * (1.0 - smoothstep(8.0, 40.0, hg)) * (1.0 - fire);
    // solid core out to ~70% of the radius; only the shell is carved into lobes
    float rim = 1.0 - smoothstep(0.68 - 0.1 * young + 0.12 * creep, 1.06 + 0.1 * creep, e + (big - 0.5) * (0.55 + 0.25 * young));
    gDbg = uDebug > 2.5 ? nb.b : uDebug > 1.5 ? nb.r : big;
    den *= rim;
    // fine erosion at the edges (wisps), solid core
    vec4 n2 = texture(tNoise, qa * (1.0 / 125.0) + gWarp * 2.3 + vec3(uTime * 0.004, -rise * 2.5, 0.0));
    float g2 = n2.g;
    if (uErodeAnim > 0.0) {
      // animated erosion: a second, counter-scrolling octave boils the wisps on the shell
      vec4 n3 = texture(tNoise, qa * (1.0 / 65.0) - gWarp * 3.1 + vec3(-uTime * 0.011, uTime * 0.017, uTime * 0.008));
      float tw = 0.5 + 0.5 * sin(uTime * 0.9 + n2.b * 6.283);
      // added as signed detail (not a blend) so the wisps keep their contrast while they boil
      g2 = clamp(g2 + (mix(n3.g, n3.r, tw) - 0.5) * 0.45 * uErodeAnim, 0.0, 1.0);
    }
    float er = (1.0 - g2) * (0.4 + 0.2 * young) * smoothstep(0.45, 0.95, e);
    den = clamp((den - er) / max(1.0 - er, 0.05), 0.0, 1.0) * mix(0.8 + 0.4 * n2.b, 1.0, 1.0 - smoothstep(0.4, 0.8, e));
    // crisp boundary: no faint haze tail drifting over nearby facades
    den *= smoothstep(0.03, 0.16, den);
  } else {
    den *= 1.0 - smoothstep(0.75, 1.02, e);
  }
  return den * dsc;   // density scale after the erosion so thin plumes keep their shape
}

void main() {
  vec2 uv = vUv;
  // view ray (jittered projection: matches the depth buffer)
  vec4 pv = uProjInv * vec4(uv * 2.0 - 1.0, 1.0, 1.0);
  vec3 rdV = normalize(pv.xyz / pv.w);
  vec3 rd = normalize(mat3(uCamWorld) * rdV);
  vec3 ro = uCamWorld[3].xyz;
  float tScene = 1e6;
  if (uHasDepth > 0.5) {
    float z = texture2D(tDepth, uv).r;
    if (z < 0.99999) tScene = linDepth(z) / max(-rdV.z, 1e-4);
  }
  // union of the volume AABBs along the ray
  float t0 = 1e9, t1 = -1.0;
  vec3 inv = 1.0 / (rd + vec3(1e-6));
  for (int i = 0; i < NV; i++) {
    if (uVO[i].w < 0.0) continue;
    vec3 a = (uVB0[i].xyz - ro) * inv, b = (uVB1[i].xyz - ro) * inv;
    vec3 lo = min(a, b), hi = max(a, b);
    float n = max(max(lo.x, lo.y), lo.z), f = min(min(hi.x, hi.y), hi.z);
    if (f > max(n, 0.0)) { t0 = min(t0, max(n, 0.0)); t1 = max(t1, f); }
  }
  t1 = min(t1, tScene);
  if (t1 <= t0) { gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0); return; }
  // cuts that pass near this ray segment
  gMask = 0;
  for (int i = 0; i < 8; i++) {
    float age = uTime - uCutA[i].w;
    if (age < 0.0 || age > 2.2) continue;
    vec3 a = uCutA[i].xyz, u = uCutB[i].xyz - a;
    vec3 w0 = ro - a;
    float A = dot(rd, rd), B = dot(rd, u), C = dot(u, u), D = dot(rd, w0), E = dot(u, w0);
    float den = A * C - B * B;
    float sc = den > 1e-4 ? clamp((B * E - C * D) / den, t0, t1) : t0;
    float tc = clamp((B * sc + E) / max(C, 1e-4), 0.0, 1.0);
    sc = clamp((tc * B - D) / A, t0, t1);
    if (length(ro + rd * sc - (a + u * tc)) < 30.0) gMask |= (1 << i);
  }

  float steps = uSteps;
  float dt = max((t1 - t0) / steps, 2.5);
  float jit = fract(ign(gl_FragCoord.xy) + uFrame * 0.6180339887);
  float t = t0 + dt * jit;
  float cosT = dot(rd, uSunDir);
  float phase = mix(hg(cosT, 0.6), hg(cosT, -0.2), 0.3) * 4.0 * PI;
  vec3 L = vec3(0.0);
  float T = 1.0;
  float firstHit = -1.0;
  vec4 lt; vec3 aU, aD; float fire;
  vec4 lt2; vec3 aU2, aD2; float fire2;
  for (int s = 0; s < 96; s++) {
    if (float(s) >= steps || t > t1 || T < 0.006) break;
    vec3 p = ro + rd * t;
    float thin;
    vec3 q = blastWarp(p, thin);
    float den = density(q, true, lt, aU, aD, fire) * thin;
    if (gMask != 0 && den > 0.0) den *= carve(q);
    if (den > 0.001) {
      float sig = den * uSigma;
      float tr = exp(-sig * dt);
      if (firstHit < 0.0) firstHit = t;
      float lightFade = lt.z;
      // sun: precomputed voxel transmittance (thins as the cloud fades) x fine self-shadow tap
      float Ts = pow(max(lt.x, 1e-3), lightFade);
      if (uLocalShadow > 0.5) {
        float ds = density(q + uSunDir * 26.0, false, lt2, aU2, aD2, fire2);
        Ts *= exp(-ds * uSigma * 26.0 * 1.6 * lightFade);
      }
      float powder = 1.0 - 0.7 * exp(-den * 3.0);
      // lobe occlusion: smoke just above shades the ambient (creases between billows)
      float ao = 1.0;
      if (uLocalShadow > 0.5) {
        float du = density(q + vec3(0.0, 22.0, 0.0) - rd * 10.0, false, lt2, aU2, aD2, fire2);
        ao = exp(-du * 1.6);
      }
      vec3 sunL = uSunCol * uWarm * (Ts * phase * 0.5 * powder + pow(max(lt.x, 1e-3), 0.5 * lightFade) * 0.08);
      // ambient: GI irradiance above / below, sky visibility from the CPU, darker deep inside
      // multiple scattering keeps the shadow side luminous: ~3:1 lit/shadow, not black
      vec3 amb = mix(aD, aU, clamp(lt.y * 1.1, 0.0, 1.0)) * (0.34 + 0.7 * lt.y) * (0.45 + 0.55 * ao);
      vec3 alb = mix(uAlbedo, vec3(0.16, 0.15, 0.14), fire);
      vec3 S = alb * (sunL + amb) / PI;
      L += T * S * (1.0 - tr);
      T *= tr;
    }
    t += dt;
  }
  // aerial perspective on the smoke itself (it is drawn after the haze pass)
  if (firstHit > 0.0 && uFog.w > 0.0) {
    float f = 1.0 - exp(-pow(uFog.w * firstHit, 2.0));
    L = mix(L, uFog.rgb * (1.0 - T), f);
  }
  gl_FragColor = vec4(L, T);
  if (uDebug > 0.5) {
    // debug: value at the first sample of the volume (2 = rim coordinate, 1 = lobe noise)
    vec4 l0; vec3 a0, a1; float f0;
    gDbg = 0.0;
    float dd = 0.0;
    for (int s = 0; s < 96; s++) { float tt = t0 + float(s) * dt; if (tt > t1) break; dd = density(ro + rd * tt, false, l0, a0, a1, f0); if (dd > 0.01) break; }
    gl_FragColor = vec4(vec3(gDbg), dd > 0.01 ? 0.0 : 1.0);
    if (dd <= 0.01) gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0);
  }
}`;

// Depth-aware upsample of the half-res march onto the full-res FX buffer.
export const UPSAMPLE_FRAG = /* glsl */`
precision highp float;
uniform sampler2D tMarch;
uniform sampler2D tDepth;
uniform float uHasDepth;
uniform vec2 uNearFar;
uniform vec2 uLowRes;
uniform vec2 uFullRes;
uniform float uOn;
varying vec2 vUv;
float linDepth(float d) {
  float n = uNearFar.x, f = uNearFar.y;
  return 2.0 * n * f / (f + n - (d * 2.0 - 1.0) * (f - n));
}
void main() {
  if (uOn < 0.5) discard;
  vec2 uv = gl_FragCoord.xy / uFullRes;
  vec2 lp = uv * uLowRes - 0.5;
  vec2 b = floor(lp), f = lp - b;
  vec4 acc = vec4(0.0);
  float wsum = 0.0;
  float zc = uHasDepth > 0.5 ? linDepth(texture2D(tDepth, uv).r) : 1.0;
  for (int j = 0; j < 2; j++) for (int i = 0; i < 2; i++) {
    vec2 c = b + vec2(float(i), float(j));
    vec2 cuv = (c + 0.5) / uLowRes;
    float w = (i == 0 ? 1.0 - f.x : f.x) * (j == 0 ? 1.0 - f.y : f.y) + 1e-3;
    if (uHasDepth > 0.5) {
      float z = linDepth(texture2D(tDepth, cuv).r);
      w *= 1.0 / (1e-3 + abs(z - zc) / max(zc * 0.02, 1.0));
    }
    acc += texture2D(tMarch, cuv) * w;
    wsum += w;
  }
  acc /= max(wsum, 1e-5);
  if (acc.a > 0.998 && dot(acc.rgb, vec3(1.0)) < 1e-4) discard;
  gl_FragColor = acc;   // blend: dst * a + rgb
}`;

// Tiling 3D noise generators (rendered once into 3D render targets, slice by slice).
export const NOISE3D_FRAG = /* glsl */`
precision highp float;
uniform float uZ;
uniform float uN;
uniform int uKind;    // 0 = billows/detail, 1 = curl
vec3 h33(vec3 p) {
  p = vec3(dot(p, vec3(127.1, 311.7, 74.7)), dot(p, vec3(269.5, 183.3, 246.1)), dot(p, vec3(113.5, 271.9, 124.6)));
  return fract(sin(p) * 43758.5453123);
}
float pgrad(vec3 p, float per) {
  vec3 i = floor(p), f = fract(p);
  vec3 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float r = 0.0;
  float n000 = dot(h33(mod(i, per)) * 2.0 - 1.0, f);
  float n100 = dot(h33(mod(i + vec3(1, 0, 0), per)) * 2.0 - 1.0, f - vec3(1, 0, 0));
  float n010 = dot(h33(mod(i + vec3(0, 1, 0), per)) * 2.0 - 1.0, f - vec3(0, 1, 0));
  float n110 = dot(h33(mod(i + vec3(1, 1, 0), per)) * 2.0 - 1.0, f - vec3(1, 1, 0));
  float n001 = dot(h33(mod(i + vec3(0, 0, 1), per)) * 2.0 - 1.0, f - vec3(0, 0, 1));
  float n101 = dot(h33(mod(i + vec3(1, 0, 1), per)) * 2.0 - 1.0, f - vec3(1, 0, 1));
  float n011 = dot(h33(mod(i + vec3(0, 1, 1), per)) * 2.0 - 1.0, f - vec3(0, 1, 1));
  float n111 = dot(h33(mod(i + vec3(1, 1, 1), per)) * 2.0 - 1.0, f - vec3(1, 1, 1));
  return mix(mix(mix(n000, n100, u.x), mix(n010, n110, u.x), u.y), mix(mix(n001, n101, u.x), mix(n011, n111, u.x), u.y), u.z);
}
float pworley(vec3 p, float per) {
  vec3 i = floor(p), f = fract(p);
  float d = 1.0;
  for (int z = -1; z <= 1; z++) for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec3 o = vec3(float(x), float(y), float(z));
    vec3 c = o + h33(mod(i + o, per)) - f;
    d = min(d, dot(c, c));
  }
  return sqrt(d);
}
float pfbm(vec3 p, float per, int oct) {
  float a = 0.5, s = 0.0, n = 0.0;
  for (int i = 0; i < 6; i++) { if (i >= oct) break; s += a * pgrad(p, per); n += a; p *= 2.0; per *= 2.0; a *= 0.5; }
  return s / n;
}
float wfbm(vec3 p, float per) {
  return (1.0 - pworley(p, per)) * 0.625 + (1.0 - pworley(p * 2.0, per * 2.0)) * 0.25 + (1.0 - pworley(p * 4.0, per * 4.0)) * 0.125;
}
void main() {
  vec3 p = vec3(gl_FragCoord.xy, uZ + 0.5) / uN;   // 0..1, tiles
  if (uKind == 0) {
    float per = 4.0;
    float pn = pfbm(p * per, per, 5) * 0.5 + 0.5;
    float w = wfbm(p * per, per);
    // perlin-worley: billowy, connected lumps
    float pw = clamp(w * 0.7 + pn * 0.3, 0.0, 1.0);
    float det = wfbm(p * 8.0, 8.0);
    float fb = pfbm(p * 6.0, 6.0, 4) * 0.5 + 0.5;
    gl_FragColor = vec4(pw, det, fb, 1.0);
  } else {
    // curl of a periodic vector potential (finite differences)
    float per = 3.0, e = 0.5 / uN;
    vec3 q = p * per;
    float s = per;
    #define PSI(v) vec3(pfbm((v), s, 3), pfbm((v) + vec3(31.3, 17.1, 7.9), s, 3), pfbm((v) + vec3(11.7, 43.1, 23.5), s, 3))
    float h = e * per;
    vec3 dx = (PSI(q + vec3(h, 0, 0)) - PSI(q - vec3(h, 0, 0))) / (2.0 * h);
    vec3 dy = (PSI(q + vec3(0, h, 0)) - PSI(q - vec3(0, h, 0))) / (2.0 * h);
    vec3 dz = (PSI(q + vec3(0, 0, h)) - PSI(q - vec3(0, 0, h))) / (2.0 * h);
    vec3 curl = vec3(dy.z - dz.y, dz.x - dx.z, dx.y - dy.x);
    gl_FragColor = vec4(clamp(curl * 0.25 + 0.5, 0.0, 1.0), 1.0);
  }
}`;
