// Volumetric sun light (in-scattering) at reduced resolution.
//   * per pixel: march camera -> opaque depth (capped), sampling the static whole-map sun shadow
//     cascade (hardware compare) with interleaved-gradient jitter that changes every frame;
//   * density: low height-falloff haze outdoors, thicker "dust in the air" where the baked sky
//     visibility says the space is enclosed, so shafts through doorways / roof gaps read strongly
//     while open daylight stays a gentle forward-scatter glow;
//   * Henyey-Greenstein phase (forward lobe + isotropic floor);
//   * temporal accumulation with camera reprojection; the atmosphere pass does the bilateral
//     upsample (alpha = linear depth of the low-res sample).
import * as THREE from 'three';
import { fsMaterial, makeRT, Blitter, NOISE_GLSL } from './common.js';
import { REPROJ_GLSL } from './taa.js';

const FS = REPROJ_GLSL + NOISE_GLSL + /* glsl */`
precision highp sampler2DShadow;
uniform sampler2D tDepth, tHist;
uniform sampler2DShadow rpShadowMap0, rpShadowMap1, rpShadowMap2, rpShadowMap3;
uniform mat4 rpShadowMat[4];
uniform vec4 rpShadowParams[4];
uniform vec4 rpShadowSplit;
uniform int rpShadowDyn;
uniform float uDynCasters;
uniform highp sampler3D rpGI3;
uniform vec3 rpGIMin, rpGIInvSize;
uniform float rpGIOn;
uniform vec3 uCamPos, uSunDir, uSunCol;
uniform vec4 uDens;   // x base density, y height falloff 1/H, z base height, w enclosed boost
uniform float uMaxDist, uFrame, uHistOK, uG, uSteps, uShaft, uCanyon, uCanyonGate;
uniform vec2 uLowTexel, uFullTexel;
varying vec2 vUv;

float hg(float c, float g) { float g2 = g * g; return (1.0 - g2) / (12.566371 * pow(max(1.0 + g2 - 2.0 * g * c, 1e-4), 1.5)); }

float staticVis(vec3 p) {
  vec4 c = rpShadowMat[3] * vec4(p, 1.0);
  if (c.x <= 0.0 || c.x >= 1.0 || c.y <= 0.0 || c.y >= 1.0 || c.z >= 1.0) return 1.0;
  return texture(rpShadowMap3, vec3(c.xy, c.z - 0.0008));
}
// near the camera, the dynamic cascades add props / characters / doors to the shafts
float sunVis(vec3 p, float vz) {
  float st = staticVis(p);
  if (uDynCasters < 0.5) return st;
  int i = -1;
  if (rpShadowDyn > 0 && vz < rpShadowSplit.x) i = 0;
  else if (rpShadowDyn > 1 && vz < rpShadowSplit.y) i = 1;
  if (i < 0) return st;
  vec4 c = rpShadowMat[i] * vec4(p, 1.0);
  if (c.x <= 0.0 || c.x >= 1.0 || c.y <= 0.0 || c.y >= 1.0 || c.z >= 1.0) return st;
  vec3 q = vec3(c.xy, c.z - rpShadowParams[i].y);
  float s = i == 0 ? texture(rpShadowMap0, q) : texture(rpShadowMap1, q);
  return rpShadowParams[i].w > 0.5 ? min(s, st) : s;
}
// x: enclosed (roofed hall, tunnel), y: street slot (sky seen only between facades; zero
// below 0.3 sky visibility so the street haze never reaches under roofs)
vec2 enclosure(vec3 p) {
  if (rpGIOn < 0.5) return vec2(0.0);
  float v = texture(rpGI3, (p - rpGIMin) * rpGIInvSize).r;
  return vec2(1.0 - smoothstep(0.05, 0.6, v), (uCanyonGate > 0.0 ? smoothstep(uCanyonGate, uCanyonGate + 0.1, v) : smoothstep(0.08, 0.25, v)) * (1.0 - smoothstep(0.55, 0.85, v)));
}

void main() {
  // farthest depth of the 2x2 full-res footprint: a thin foreground edge must not cut the ray
  float d = texture(tDepth, vUv).r;
  float z = d >= 1.0 ? 1e6 : rpLinearDepth(d);
  vec3 vd = vec3((vUv * 2.0 - 1.0) * uTanHalf, -1.0);
  float vlen = length(vd);
  vec3 rd = normalize((uCamWorld * vec4(vd / vlen, 0.0)).xyz);
  // sky already carries its own in-scatter: only the near part adds the sun glow there
  float dist = min(z * vlen, d >= 1.0 ? uMaxDist * 0.35 : uMaxDist);
  float n = uSteps;
  float fz = -(uCamWorld[2].xyz).x * rd.x - (uCamWorld[2].xyz).y * rd.y - (uCamWorld[2].xyz).z * rd.z; // view depth per unit t
  float jit = rpIGN(gl_FragCoord.xy + uFrame * 5.588238);
  float acc = 0.0, tau = 0.0, visSum = 0.0;
  float prevT = 0.0;
  for (int i = 0; i < 32; i++) {
    if (float(i) >= n) break;
    // quadratic distribution: more samples near the camera, where shafts are resolved
    float u = (float(i) + jit) / n;
    float t = u * u * dist;
    float dt = t - prevT; prevT = t;
    vec3 p = uCamPos + rd * t;
    float h = p.y - uDens.z;
    float sv = sunVis(p, t * fz);
    vec2 en = enclosure(p);
    // sunlit air in a slot between facades seeds a shaft just like a roof opening does
    float dens = uDens.x * exp(-max(h, 0.0) * uDens.y) * (1.0 + uDens.w * en.x + uCanyon * en.y * sv);
    visSum += sv;
    acc += sv * dens * exp(-tau) * dt;
    tau += dens * dt;
  }
  // shaft emphasis: rays that also cross shadow (arches, awnings, roof gaps) get their lit
  // segments boosted, rays through uniformly sunlit open air do not (keeps daylight clean)
  acc *= 1.0 + uShaft * (1.0 - visSum / max(n, 1.0));
  float cosT = dot(rd, uSunDir);
  float ph = mix(hg(cosT, uG), 0.0795775, 0.3);
  vec3 L = uSunCol * ph * acc;
  if (any(isnan(L)) || any(isinf(L))) L = vec3(0.0);
  // temporal accumulation
  if (uHistOK > 0.5) {
    vec2 pu = rpReproject(vUv, d);
    if (pu.x > 0.0 && pu.y > 0.0 && pu.x < 1.0 && pu.y < 1.0) {
      vec4 h = texture(tHist, pu);
      float zr = h.a;
      float zc = min(z, 1e5);
      float ok = 1.0 - smoothstep(0.05, 0.2, abs(zr - zc) / max(zc, 1.0));
      L = mix(L, h.rgb, 0.85 * ok);
    }
  }
  gl_FragColor = vec4(L, min(z, 1e5));
}`;

export class Volumetrics {
  constructor(lightUniforms, shadowUniforms, reproj) {
    this.blit = new Blitter();
    this.rt = [makeRT(1, 1, { name: 'rp.volA' }), makeRT(1, 1, { name: 'rp.volB' })];
    this.cur = 0;
    this.valid = false;
    this.scale = 0.5;
    this.material = fsMaterial({ name: 'rp.volumetric', fragmentShader: FS, uniforms: {
      ...reproj,
      tDepth: { value: null }, tHist: { value: null },
      rpShadowMap0: shadowUniforms.rpShadowMap0, rpShadowMap1: shadowUniforms.rpShadowMap1,
      rpShadowMap2: shadowUniforms.rpShadowMap2, rpShadowMap3: shadowUniforms.rpShadowMap3,
      rpShadowMat: shadowUniforms.rpShadowMat, rpShadowParams: shadowUniforms.rpShadowParams,
      rpShadowSplit: shadowUniforms.rpShadowSplit, rpShadowDyn: shadowUniforms.rpShadowDyn, uDynCasters: { value: 1 },
      rpGI3: lightUniforms.rpGI3, rpGIMin: lightUniforms.rpGIMin, rpGIInvSize: lightUniforms.rpGIInvSize, rpGIOn: lightUniforms.rpGIOn,
      uCamPos: { value: new THREE.Vector3() }, uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uSunCol: { value: new THREE.Color() },
      uDens: { value: new THREE.Vector4(2e-5, 1 / 500, 0, 6) },
      uMaxDist: { value: 2600 }, uFrame: { value: 0 }, uHistOK: { value: 0 }, uG: { value: 0.75 }, uSteps: { value: 16 }, uShaft: { value: 4 }, uCanyon: { value: 24 }, uCanyonGate: { value: 0.3 },
      uLowTexel: { value: new THREE.Vector2() }, uFullTexel: { value: new THREE.Vector2() },
    } });
    this.w = this.h = 1;
  }

  get texture() { return this.rt[this.cur].texture; }

  setSize(W, H, scale = this.scale) {
    this.scale = scale;
    const w = Math.max(1, Math.round(W * scale)), h = Math.max(1, Math.round(H * scale));
    if (w === this.w && h === this.h) return;
    this.w = w; this.h = h;
    for (const rt of this.rt) rt.setSize(w, h);
    this.material.uniforms.uLowTexel.value.set(1 / w, 1 / h);
    this.material.uniforms.uFullTexel.value.set(1 / W, 1 / H);
    this.valid = false;
  }

  render(renderer, depth) {
    const U = this.material.uniforms;
    U.tDepth.value = depth;
    U.tHist.value = this.rt[this.cur].texture;
    U.uHistOK.value = this.valid ? 1 : 0;
    U.uFrame.value = (U.uFrame.value + 1) % 256;
    this.cur ^= 1;
    this.blit.draw(renderer, this.material, this.rt[this.cur]);
    this.valid = true;
  }

  dispose() { for (const rt of this.rt) rt.dispose(); this.blit.dispose(); }
}
