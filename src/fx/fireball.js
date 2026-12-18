// Explosion fireball flipbook, rendered once at boot: 16 frames (4x4) of a raymarched,
// noise-displaced fireball that expands, cools and turns to soot, self-shadowed from above.
// Channels: R alpha (coverage), G emission (temperature, 0..1), B baked light (0..1,
// light from above), A rim / thinness (for forward-scatter edges). Particles index it with
// sprite >= 64 (see shaders/particle.js).
import * as THREE from 'three';

const FRAG = /* glsl */`
precision highp float;
precision highp sampler3D;
uniform sampler3D tNoise;
uniform float uSize;
uniform float uFrames;   // frames per side (4)
float n3(vec3 p) { return texture(tNoise, p).r; }
void main() {
  vec2 px = gl_FragCoord.xy;
  float cell = uSize / uFrames;
  vec2 fc = floor(px / cell);
  float f = fc.x + fc.y * uFrames;              // frame index
  float t = f / (uFrames * uFrames - 1.0);      // 0..1 life
  vec2 uv = (px - fc * cell) / cell * 2.0 - 1.0; // -1..1 in the frame
  // edge guard (mip / bilinear bleed)
  if (max(abs(uv.x), abs(uv.y)) > 0.985) { gl_FragColor = vec4(0.0); return; }
  float R = mix(0.42, 0.82, 1.0 - pow(1.0 - t, 2.5));
  vec3 seed = vec3(0.37, 0.11, 0.73);
  vec3 L = normalize(vec3(-0.25, 0.9, 0.35));
  float T = 1.0, em = 0.0, lit = 0.0, rim = 0.0;
  const int N = 28;
  float dz = 2.0 / float(N);
  for (int i = 0; i < N; i++) {
    vec3 p = vec3(uv, 1.0 - (float(i) + 0.5) * dz);
    // rising, churning domain
    vec3 q = p * 0.42 + seed + vec3(0.0, -t * 0.22, t * 0.08);
    float nb = n3(q);
    float nd = n3(q * 2.7 + 0.31);
    float r = length(p * vec3(1.0, 0.9 + 0.2 * t, 1.0) - vec3(0.0, 0.18 * t, 0.0));
    float shape = R * (0.45 + 0.85 * nb + 0.25 * nd) - r;
    float den = smoothstep(0.0, 0.12 + 0.1 * t, shape) * (1.0 - 0.35 * t);
    if (den < 0.003) continue;
    // temperature: hot core that shrinks and cools; turbulent hot pockets early on
    float core = clamp(1.0 - r / (R * (0.55 + 0.4 * nd)), 0.0, 1.0);
    // early: the whole ball is incandescent; soot patches spread over the lumps as it cools
    float heat = pow(1.0 - t, 1.25);
    float soot = smoothstep(0.78 - 0.7 * t, 0.98 - 0.55 * t, nd * 0.6 + nb * 0.4);
    // turbulent: hot cores between darker, cooler folds from the very first frame
    float temp = heat * (0.35 + 0.75 * nd * nd) * (1.0 - soot) + core * heat * 0.35;
    // self shadow toward the light (4 taps)
    float tau = 0.0;
    for (int k = 1; k <= 4; k++) {
      vec3 ps = p + L * float(k) * 0.13;
      vec3 qs = ps * 0.42 + seed + vec3(0.0, -t * 0.22, t * 0.08);
      float rs = length(ps * vec3(1.0, 0.9 + 0.2 * t, 1.0) - vec3(0.0, 0.18 * t, 0.0));
      tau += smoothstep(0.0, 0.15, R * (0.45 + 0.85 * n3(qs) + 0.25 * n3(qs * 2.7 + 0.31)) - rs);
    }
    float sh = exp(-tau * 1.1);
    float a = 1.0 - exp(-den * dz * 6.5);
    em += T * a * clamp(temp, 0.0, 1.0);
    lit += T * a * (0.15 + 0.85 * sh);
    rim += T * a * (1.0 - den);
    T *= 1.0 - a;
    if (T < 0.01) break;
  }
  float alpha = 1.0 - T;
  float inv = alpha > 1e-3 ? 1.0 / alpha : 0.0;
  gl_FragColor = vec4(alpha, clamp(em * inv * 1.15, 0.0, 1.0), clamp(lit * inv, 0.0, 1.0), clamp(rim * inv, 0.0, 1.0));
}`;

export function bakeFireball(renderer, tNoise, size = 1024) {
  if (!renderer || !tNoise) return null;
  const rt = new THREE.WebGLRenderTarget(size, size, {
    type: THREE.UnsignedByteType, format: THREE.RGBAFormat, depthBuffer: false,
    generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter,
  });
  rt.texture.colorSpace = THREE.NoColorSpace;
  rt.texture.name = 'fx.fireball';
  const mat = new THREE.ShaderMaterial({
    uniforms: { tNoise: { value: tNoise }, uSize: { value: size }, uFrames: { value: 4 } },
    vertexShader: 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: FRAG, depthTest: false, depthWrite: false,
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  const m = new THREE.Mesh(g, mat);
  m.frustumCulled = false;
  const sc = new THREE.Scene(); sc.add(m);
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const prev = renderer.getRenderTarget(), prevAuto = renderer.autoClear;
  renderer.autoClear = false;
  renderer.setRenderTarget(rt);
  renderer.render(sc, cam);
  renderer.setRenderTarget(prev);
  renderer.autoClear = prevAuto;
  g.dispose(); mat.dispose();
  return rt;
}
