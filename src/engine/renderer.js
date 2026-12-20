// Render pipeline. See CONTRACT.md §8.
//
//   world (HDR, half float, Halton-jittered) ── GTAO ── SSIL ── volumetric sun (low res)
//     ──> atmosphere composite (AO on ambient, contact shadows on direct, bounce, height fog,
//         sun shafts) ──> transparent FX ──> TAA resolve ──> sharpen / camera motion blur
//     ──> eye adaptation (GPU histogram-free log average) ──> viewmodel (unjittered, same buffer,
//     depth cleared) ──> bloom ──> tonemap + grade LUT + vignette ──> SMAA ──> grain + dither
// Every stage is a cvar; quality presets write them (low = the classic pipeline).
//
// Lighting: sun with 3 fitted cascades + a static whole-map cascade (csm.js), a baked
// irradiance volume for sky + multi-bounce sun (gi.js), all injected into every lit material
// by lighting.js. The sky model (sky.js) feeds the dome, the GI bake, the fog and the env map.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { SMAAPass } from 'three/addons/postprocessing/SMAAPass.js';
import { World } from '../core/world.js';
import { defCvar, cvarDefs } from '../core/cvars.js';
import { Dbg } from '../core/debug.js';
import { skyUniforms, createSkyDome, SkyEnv, setSkyParams } from './sky.js';
import { SunShadows, STATIC_SLOT, shadowUniforms } from './csm.js';
import { lightUniforms, setupMaterial, setupTree } from './lighting.js';
import { GIVolume } from './gi.js';
import { GTAO } from './post/ao.js';
import { AtmospherePass } from './post/atmosphere.js';
import { Bloom } from './post/bloom.js';
import { TonemapPass, buildGradeLUT } from './post/tonemap.js';
import { FinalPass } from './post/final.js';
import { TAA } from './post/taa.js';
import { EyeAdaptation } from './post/exposure.js';
import { Volumetrics } from './post/volumetric.js';
import { SSIL } from './post/ssil.js';
import { SSR } from './post/ssr.js';
import { VelocityPass } from './post/velocity.js';
import { makeRT } from './post/common.js';

const CV = {
  exposure: [1.08, 0.05, 8, 'scene exposure (pre-tonemap multiplier)'],
  bloom_strength: [0.04, 0, 1, 'bloom mix'],
  bloom_threshold: [3.2, 0, 20, 'bloom luminance threshold (exposed HDR)'],
  ao_intensity: [2.2, 0, 4, 'GTAO power (0 = off)'],
  ao_radius: [42, 4, 200, 'GTAO world radius (units)'],
  fog_density: [0.25, 0, 40, 'height fog density (multiplier)'],
  sun_intensity: [1.0, 0, 4, 'sun intensity (x map value)'],
  sky_intensity: [1.0, 0, 4, 'sky light intensity (x) — rebakes GI'],
  bounce_intensity: [1.56, 0, 3, 'bounce light (x) — rebakes GI'],
  saturation: [0.54, 0, 2, 'grade saturation'],
  contrast: [1.24, 0.3, 2, 'grade S-curve (1 = neutral)'],
  highlights: [0.22, 0, 0.5, 'grade highlight stretch'],
  grain: [0.15, 0, 3, 'film grain amount'],
  vignette: [0.22, 0, 1, 'vignette strength'],
  shadow_bias: [1.0, 0, 5, 'shadow bias (x)'],
  fov: [90, 50, 130, 'field of view (CS horizontal @4:3)'],
  warmth: [0.0, -1, 1, 'white balance: + warmer, - cooler'],
  r_tonemap: [0, 0, 1, '0 = ACES fitted, 1 = AgX'],
  r_ao: [1, 0, 1, 'ambient occlusion'],
  r_bloom: [1, 0, 1, 'bloom'],
  r_smaa: [1, 0, 1, 'SMAA'],
  r_gi: [1, 0, 1, 'irradiance volume (0 = flat hemisphere)'],
  r_shadows: [1, 0, 1, 'sun shadows'],
  cloth_transmission: [0.22, 0, 1, 'sunlight through thin cloth (awnings, banners) seen from the shade side'],
  amb_floor: [0.02, 0, 0.1, 'black floor: soft toe at this exposed luminance before the filmic curve, no crushed blacks (0 = off)'],
  albedo_floor: [0.035, 0, 0.2, 'indirect-only minimum albedo: dark dyes keep shade detail'],
  r_wallgrad: [1, 0, 2, 'warm ground bounce on the bottom ~1.5 m of walls facing sunlit ground (0 = off)'],
  r_skyfill: [1, 0, 3, 'cool sky fill toward the top of walls, x0.03 of open-sky light (0 = off)'],
  r_pcss: [1, 0, 1, 'contact-hardening sun shadows (blocker search + wide penumbra)'],
  sun_penumbra: [0.006, 0, 0.05, 'PCSS: penumbra radius per unit of caster distance (sun disc ~0.0047; a little wider for haze)'],
  sun_elevation: [0, 0, 89, 'look: sun elevation override (deg), 0 = the map sun'],
  sun_azimuth: [0, -180, 180, 'look: rotate the sun azimuth (deg)'],
  sun_warm: [0, 0, 1, 'look: late-afternoon sun colour (0 = map colour)'],
  fog_ochre: [0, 0, 1, 'look: tint the aerial perspective toward airborne ochre dust'],
  fog_start: [0, 0, 4000, 'look: distance (units) before the aerial haze starts'],
  sky_dust: [0, 0, 1, 'look: veil the sky with the dust haze colour'],
  grade_shadow_warm: [0, 0, 1, 'look: warm (instead of cool) shadow split-tone'],
  grade_lift: [0.004, 0, 0.05, 'look: grade black lift'],
  surface_dust: [0, 0, 1, 'look: settled dust on surfaces (strongest on upward faces; not on agents)'],
  r_debugview: [0, 0, 5, '1 indirect, 2 sun vis, 3 irradiance, 4 AO, 5 sky visibility'],
  r_style: ['realistic', 0, 0, 'whole-game look: classic (round 5) | realistic | duststorm'],
  r_static_cache: [0, 0, 1, 'reuse the world render when nothing moved (on in the harness)'],
  // next-gen stages (quality presets overwrite these)
  r_taa: [1, 0, 1, 'temporal anti-aliasing (Halton jitter + reprojection)'],
  r_taa_sharpen: [0.3, 0, 1, 'TAA output sharpen'],
  r_taa_feedback: [0.9, 0.5, 0.98, 'TAA history weight'],
  r_autoexposure: [1, 0, 1, 'eye adaptation'],
  ae_strength: [0.78, 0, 1, 'eye adaptation: fraction of the brightness difference compensated'],
  ae_ref: [-2.25, -10, 8, 'eye adaptation: log2 scene luminance that needs no correction'],
  ae_min: [0.55, 0.1, 1, 'eye adaptation: min exposure multiplier'],
  ae_max: [3.0, 1, 8, 'eye adaptation: max exposure multiplier'],
  ae_speed_up: [1.1, 0.05, 20, 'eye adaptation: opening-up rate (1/s, dark target)'],
  ae_speed_down: [1.5, 0.05, 20, 'eye adaptation: closing-down rate (1/s, bright target)'],
  r_volumetric: [1, 0, 2, 'volumetric sun: 0 off, 1 cheap, 2 full'],
  vol_intensity: [3.0, 0, 12, 'volumetric sun brightness'],
  vol_density: [1.5e-5, 0, 1e-3, 'volumetric base density (open air)'],
  vol_enclosed: [20, 0, 100, 'volumetric density boost in enclosed spaces (dust)'],
  r_ssil: [1, 0, 1, 'screen-space indirect light (fine-scale bounce)'],
  ssil_intensity: [1.45, 0, 4, 'screen-space bounce strength'],
  ssil_radius: [40, 8, 300, 'screen-space bounce radius (units)'],
  ssil_depth_reject: [12, 0, 200, 'SSIL: drop senders this far off the receiver depth + coplanar senders (0 = off)'],
  r_contactshadows: [1, 0, 1, 'screen-space contact shadows toward the sun'],
  cs_length: [9, 1, 60, 'contact shadow ray length (units)'],
  r_motionblur: [0.3, 0, 1, 'camera motion blur shutter (0 = off, 0.5 = 180 degrees)'],
  white_knee: [0.86, 0.5, 1, 'grade: display level where highlights start rolling off toward white (1 = hard clip)'],
  ao_direct: [0, 0, 1, 'AO share applied to direct light (contact darkening in sun)'],
  ae_overshoot: [0.55, 0.3, 1.5, 'eye adaptation damping (<1 overshoots briefly, 1 = none)'],
  sky_saturation: [1.15, 0.5, 2, 'sky saturation'],
  r_ssr: [1, 0, 1, 'screen-space reflections (metal, glass, polished / wet stone)'],
  ssr_max_roughness: [0.55, 0.05, 1, 'SSR: roughest surface that gets screen-space reflections'],
  ssr_distance: [2400, 100, 8000, 'SSR: max ray length (units, grows with distance)'],
  r_velocity: [1, 0, 1, 'per-object motion vectors for TAA (characters, grenades)'],
  vol_shafts: [6, 0, 16, 'volumetric: boost of lit dust where a ray also crosses shadow'],
  vol_canyon: [24, 0, 100, 'volumetric: dust boost for sunlit air between facades (street shafts)'],
  vol_canyon_gate: [0.3, 0, 0.6, 'volumetric: street haze needs at least this sky visibility, none under roofs (0 = off)'],
  vol_dynamic: [1, 0, 1, 'volumetric sun: props/characters cast shafts near the camera'],
  r_postdebug: [0, 0, 5, '1 AO, 2 contact shadows, 3 screen-space bounce, 4 volumetric sun, 5 SSR'],
};
for (const [k, [v, a, b, h]] of Object.entries(CV)) defCvar(k, k === 'r_static_cache' && World.harness ? 1 : v, a, b, h);

// ---- r_style: whole-game look presets --------------------------------------------------------
// A style only SETS other cvars (renderer look + the other teams' art switches), so switching
// back restores everything. "classic" = the round-5 look exactly (every round-6 switch off).
const _warmSun = new THREE.Color(1.0, 0.6, 0.34);
const STYLE_KEYS = {
  // renderer round-6 features: [round-5 value (off), round-6 default]
  r_pcss: [0, 1], r_wallgrad: [0, 1], r_skyfill: [0, 1], ssil_depth_reject: [0, 12],
  vol_canyon_gate: [0, 0.3], cloth_transmission: [0, 0.22], albedo_floor: [0, 0.035], amb_floor: [0, 0.02],
};
const LOOK_KEYS = ['sun_elevation', 'sun_azimuth', 'sun_warm', 'fog_density', 'fog_ochre', 'fog_start', 'sky_dust',
  'saturation', 'contrast', 'warmth', 'grain', 'vignette', 'grade_shadow_warm', 'grade_lift', 'surface_dust',
  'exposure', 'vol_intensity', 'vol_density', 'vol_shafts', 'fx_amb_dust', 'fx_wind'];
const DUSTSTORM = {
  sun_elevation: 21, sun_azimuth: 0, sun_warm: 0.85,
  fog_density: 8, fog_ochre: 1, fog_start: 800, sky_dust: 0.88,
  saturation: 0.47, contrast: 1.42, warmth: 0.22, grain: 0.5, vignette: 0.34,
  grade_shadow_warm: 1, grade_lift: 0, amb_floor: 0, surface_dust: 0.35, exposure: 1.0,
  vol_intensity: 5, vol_density: 4e-5, vol_shafts: 8, fx_amb_dust: 3, fx_wind: 190,
};
// other teams' art switches (defined in their modules; pre-defined here when a style is chosen
// at boot so their later defCvar keeps the styled value)
const FOREIGN = {
  classic: { r_scanned: 0, r_scannedprops: 0, cl_charmodel: 'classic', cl_vmstyle: 'classic', fx_duststorm: 0,
    r_detail_close: 0, r_wear: 0, r_streaks: 0, r_wood2: 0, map_clutter: 0, map_roofdetail: 0 },
  // cl_charmodel follows the look unless the Soldiers setting or ?cl_charmodel= says otherwise
  realistic: { r_scanned: 1, r_scannedprops: 1, cl_charmodel: 'human', cl_vmstyle: 'new', fx_duststorm: 0,
    r_detail_close: 1, r_wear: 1, r_streaks: 1, r_wood2: 1, map_clutter: 1, map_roofdetail: 1 },
};
// sand streamers + heavier motes are the FX team's (fx_duststorm); the style only switches them
FOREIGN.duststorm = { ...FOREIGN.realistic, fx_duststorm: 1 };
const STYLES = ['classic', 'realistic', 'duststorm'];
const normStyle = (v) => (STYLES.includes(String(v).toLowerCase()) ? String(v).toLowerCase() : 'realistic');
const cvarDefault = (k) => (k in CV ? CV[k][0] : cvarDefs().get(k)?.value);
/** The full cvar set a style implies (foreign keys included). */
export function styleCvars(style) {
  style = normStyle(style);
  const out = {};
  for (const [k, [off, on]] of Object.entries(STYLE_KEYS)) out[k] = style === 'classic' ? off : on;
  for (const k of LOOK_KEYS) { const d = cvarDefault(k); if (d !== undefined) out[k] = d; }
  if (style === 'duststorm') Object.assign(out, DUSTSTORM);
  Object.assign(out, FOREIGN[style]);
  return out;
}
// boot style: URL ?r_style= wins, else the saved menu setting
let BOOT_STYLE = 'realistic';   // the default look (also when nothing is saved)
try {
  const q = World.params?.get?.('r_style') ?? (typeof location !== 'undefined' ? new URLSearchParams(location.search).get('r_style') : null);
  if (q) BOOT_STYLE = normStyle(q);
  else if (typeof localStorage !== 'undefined') {
    const st = JSON.parse(localStorage.getItem('dust2.settings.v1') || 'null')?.style;
    if (st) BOOT_STYLE = normStyle(st);
  }
} catch { /* no URL / storage */ }
if (BOOT_STYLE) {
  World.cvar.r_style = BOOT_STYLE;
  const sc = styleCvars(BOOT_STYLE);
  const defs = cvarDefs();
  for (const [k, v] of Object.entries(sc)) {
    if (defs.has(k)) World.cvar[k] = v;
    // not defined yet (module loads later): define it now with the styled value; the owner's
    // later defCvar() then keeps it. Only for the foreign art switches.
    else if (k in FOREIGN.classic && !(k === 'r_scanned' && World.params?.get?.('scanned') === '0') && !World.params?.get?.(k)) defCvar(k, v, typeof v === 'number' ? 0 : -Infinity, typeof v === 'number' ? 1 : Infinity, `art switch (set by r_style ${BOOT_STYLE})`);
  }
}

const QUALITY = {
  low:    { pr: 0.8, ao: 0.5, aniso: 2, bloomLevels: 5, volScale: 0.25, volSteps: 8,
            cv: { r_taa: 0, r_autoexposure: 0, r_volumetric: 0, r_ssil: 0, r_contactshadows: 0, r_motionblur: 0, r_ssr: 0, r_pcss: 0 } },
  medium: { pr: 1.0, ao: 0.5, aniso: 4, bloomLevels: 6, volScale: 0.25, volSteps: 8,
            cv: { r_taa: 1, r_autoexposure: 1, r_volumetric: 1, r_ssil: 0, r_contactshadows: 1, r_motionblur: 0, r_ssr: 0, r_pcss: 0 } },
  high:   { pr: 1.0, ao: 1.0, aniso: 8, bloomLevels: 6, volScale: 0.25, volSteps: 16, ssrSteps: 24,
            cv: { r_taa: 1, r_autoexposure: 1, r_volumetric: 2, r_ssil: 1, r_contactshadows: 1, r_motionblur: 0.25, r_ssr: 1, r_pcss: 1 } },
  ultra:  { pr: 2.0, ao: 1.0, aniso: 16, bloomLevels: 6, volScale: 0.5, volSteps: 24, ssrSteps: 32,
            cv: { r_taa: 1, r_autoexposure: 1, r_volumetric: 2, r_ssil: 1, r_contactshadows: 1, r_motionblur: 0.3, r_ssr: 1, r_pcss: 1 } },
};

// Source fov (horizontal at 4:3) -> three vertical fov
export const vfov = (hfov) => 2 * Math.atan(Math.tan((hfov * Math.PI) / 360) * 0.75) * (180 / Math.PI);

const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _v = new THREE.Vector3(), _v2 = new THREE.Vector3();
const _m4 = new THREE.Matrix4(), _q3 = new THREE.Quaternion(), _v3 = new THREE.Vector3();

// three r180's RenderTarget.setSize leaves an attached DepthTexture at its old size, which
// makes the framebuffer incomplete after a runtime resolution change: swap in a fresh one.
function fitDepth(rt) {
  const d = rt.depthTexture;
  if (!d || (d.image.width === rt.width && d.image.height === rt.height)) return;
  const n = new THREE.DepthTexture(rt.width, rt.height, d.type);
  n.format = d.format; n.minFilter = d.minFilter; n.magFilter = d.magFilter;
  d.dispose();
  rt.depthTexture = n;
}

// ---- composer passes ------------------------------------------------------------------
class WorldPass extends Pass {
  constructor(p) { super(); this.p = p; this.needsSwap = false; }
  render(renderer) {
    const p = this.p;
    if (this.skip) return; // static frame: sceneRT + AO from last frame are still valid
    renderer.setRenderTarget(p.sceneRT);
    renderer.setClearColor(0x000000, 0);
    renderer.clear(true, true, false);
    // transparent FX (smoke, particles, tracers, decals) are drawn after AO + haze (FxPass),
    // so screen-space AO and fog computed from opaque depth never shade through them
    const fx = p._collectFx();
    for (let i = 0; i < fx.length; i++) fx[i].visible = false;
    renderer.render(p._scene, p._camera);
    for (let i = 0; i < fx.length; i++) fx[i].visible = true;
    if (!p._profSplit) p._worldExtras(renderer);
  }
}

class AtmoPass extends Pass {
  constructor(p) { super(); this.p = p; this.quad = new FullScreenQuad(p.atmo.material); }
  render(renderer, writeBuffer) {
    const u = this.p.atmo.material.uniforms;
    u.tVol.value = this.p.vol.texture;
    u.tColor.value = this.p.sceneRT.texture;
    u.tDepth.value = this.p.sceneRT.depthTexture;
    renderer.setRenderTarget(writeBuffer);
    this.quad.render(renderer);
  }
}

class FxPass extends Pass {
  constructor(p) { super(); this.p = p; this.needsSwap = false; this.hidden = []; }
  render(renderer, writeBuffer, readBuffer) {
    const p = this.p, fx = p._collectFx();
    if (!fx.length) return;
    // copy opaque scene depth into the composer buffer so FX depth-test against the world
    const gl = renderer.getContext(), st = renderer.state, props = renderer.properties;
    renderer.setRenderTarget(readBuffer);
    const src = props.get(p.sceneRT).__webglFramebuffer, dst = props.get(readBuffer).__webglFramebuffer;
    if (src && dst) {
      st.bindFramebuffer(gl.READ_FRAMEBUFFER, src);
      st.bindFramebuffer(gl.DRAW_FRAMEBUFFER, dst);
      const w = p.sceneRT.width, h = p.sceneRT.height;
      gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.DEPTH_BUFFER_BIT, gl.NEAREST);
      st.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
    }
    renderer.setRenderTarget(readBuffer);
    // draw only the FX objects (lights stay visible so lit FX shade the same as in-world)
    const hid = this.hidden; hid.length = 0;
    const ch = p._scene.children;
    for (let i = 0; i < ch.length; i++) {
      const o = ch[i];
      if (o.visible && !o.isLight && !o.userData?.fx) { o.visible = false; hid.push(o); }
    }
    const sky = p.sky.visible; p.sky.visible = false;
    const sm = renderer.shadowMap.autoUpdate; renderer.shadowMap.autoUpdate = false;
    renderer.render(p._scene, p._camera);
    renderer.shadowMap.autoUpdate = sm;
    p.sky.visible = sky;
    for (let i = 0; i < hid.length; i++) hid[i].visible = true;
  }
}

class TAAPass extends Pass {
  constructor(p) { super(); this.p = p; this.needsSwap = false; }
  render(renderer, writeBuffer, readBuffer) {
    // static-frame cache: the world frame is a repeat, so the converged history is the answer
    if (this.p.passWorld.skip && this.p.taa.valid) return;
    this.p.taa.render(renderer, readBuffer.texture, this.p.sceneRT.depthTexture);
  }
}

// TAA output (sharpen) or camera motion blur; never feeds back into the history
class TAAOutPass extends Pass {
  constructor(p) { super(); this.p = p; }
  render(renderer, writeBuffer, readBuffer) {
    const p = this.p;
    const src = p.passTAA.enabled ? p.taa.texture : readBuffer.texture;
    p.taa.output(renderer, src, p.sceneRT.depthTexture, this.renderToScreen ? null : writeBuffer);
  }
}

class AEPass extends Pass {
  constructor(p) { super(); this.p = p; this.needsSwap = false; }
  render(renderer, writeBuffer, readBuffer) {
    const p = this.p;
    p.ae.render(renderer, readBuffer.texture, readBuffer.width, readBuffer.height, p._dt);
  }
}

class ViewmodelPass extends Pass {
  constructor(p) { super(); this.p = p; this.needsSwap = false; }
  render(renderer, writeBuffer, readBuffer) {
    if (!World.cvar.r_drawviewmodel) return;
    const vs = this.p._viewScene;
    if (vs.children.length <= this.p._vmBaseChildren) return;
    renderer.setRenderTarget(readBuffer);
    renderer.clear(false, true, false);
    renderer.render(vs, this.p._viewCamera);
  }
}

class BloomPass extends Pass {
  constructor(p) { super(); this.p = p; this.needsSwap = false; }
  render(renderer, writeBuffer, readBuffer) { this.p.bloom.render(renderer, readBuffer.texture); }
  setSize(w, h) { this.p.bloom.setSize(w, h); }
}

class ShaderStagePass extends Pass {
  constructor(material, input = 'tColor') { super(); this.material = material; this.input = input; this.quad = new FullScreenQuad(material); }
  render(renderer, writeBuffer, readBuffer) {
    this.material.uniforms[this.input].value = readBuffer.texture;
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    this.quad.render(renderer);
  }
}

// ---------------------------------------------------------------------------------------
export class RenderPipeline {
  constructor(canvas) {
    this.canvas = canvas;
    const r = this.renderer = new THREE.WebGLRenderer({
      canvas, antialias: false, alpha: false, stencil: false, depth: true,
      powerPreference: 'high-performance', preserveDrawingBuffer: false,
    });
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.NoToneMapping;
    r.toneMappingExposure = World.cvar.exposure ?? 1;
    r.autoClear = false;
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFShadowMap;
    r.info.autoReset = false;
    this.gl = r;
    // software rasterisers (SwiftShader in the screenshot harness) get cheaper filtering
    // settings that keep the same look; a real GPU never takes this path
    let gpu = '';
    try {
      const ctx = r.getContext();
      const ext = ctx.getExtension('WEBGL_debug_renderer_info');
      gpu = String(ctx.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : ctx.RENDERER));
    } catch { /* ignore */ }
    this.gpu = gpu;
    this.software = /swiftshader|llvmpipe|software|basic render/i.test(gpu);
    this.frame = 0;
    this._cvarEpoch = 0;
    this.quality = 'high';
    this.q = QUALITY.high;
    this.map = null;

    // scenes / cameras
    this._scene = new THREE.Scene();
    this._scene.name = 'world';
    this._camera = new THREE.PerspectiveCamera(vfov(World.cvar.fov ?? 90), 16 / 9, 1, 12000);
    this._viewScene = new THREE.Scene();
    this._viewScene.name = 'viewmodel';
    this._viewCamera = new THREE.PerspectiveCamera(vfov(68), 16 / 9, 0.5, 400);

    // sky + sun
    this.sky = createSkyDome();
    this._scene.add(this.sky);
    this.shadows = new SunShadows(this._scene);
    this.shadows.software = this.software;
    lightUniforms.rpSunDir = skyUniforms.rpSunDir;
    this.hemi = new THREE.HemisphereLight(0x9fb8d8, 0x8a6a45, 0.9); // unpatched materials only
    this.hemi.userData.rpSkip = true;
    this._scene.add(this.hemi);
    this.env = new SkyEnv(r);
    this.gi = new GIVolume(r);
    this.lightUniforms = lightUniforms; // debug access (cv/harness)

    // viewmodel light rig: sun matching the world direction + soft key so guns read in shade
    this.vmSun = new THREE.DirectionalLight(0xffffff, 3);
    this.vmKey = new THREE.DirectionalLight(0xfff2e0, 0.35);
    this.vmHemi = new THREE.HemisphereLight(0x9fb8d8, 0x8a6a45, 0.8);
    for (const l of [this.vmSun, this.vmKey, this.vmHemi]) { l.userData.rpSkip = true; this._viewScene.add(l); }
    this._viewScene.add(this.vmSun.target, this.vmKey.target);
    this._vmBaseChildren = this._viewScene.children.length;
    this.vmSunVis = 1;

    // sun defaults until a map arrives
    this.sunDir = new THREE.Vector3(0.5, 0.8, 0.3).normalize();
    this.sunColor = new THREE.Color(1, 0.95, 0.86);
    this.sunBase = 3;
    this.fogTint = new THREE.Color(1, 1, 1);

    // post
    // MRT: [0] lit HDR colour (alpha = indirect fraction), [1] G-buffer for SSR (lighting.js)
    this.sceneRT = new THREE.WebGLRenderTarget(1, 1, {
      type: THREE.HalfFloatType, format: THREE.RGBAFormat, count: 2,
      minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter,
      depthBuffer: true, stencilBuffer: false, generateMipmaps: false,
      depthTexture: Object.assign(new THREE.DepthTexture(1, 1), { type: THREE.UnsignedIntType }),
    });
    this.sceneRT.textures[0].name = 'rp.scene';
    this.sceneRT.textures[1].name = 'rp.gbuffer';
    this.sceneRT.textures[1].minFilter = this.sceneRT.textures[1].magFilter = THREE.NearestFilter;
    this.gtao = new GTAO();
    this.atmo = new AtmospherePass();
    this.atmo.material.uniforms.tAO.value = this.gtao.texture;
    this.atmo.material.uniforms.tAOZ.value = this.gtao.depthTexture;
    this.bloom = new Bloom(6);
    this.tonemap = new TonemapPass();
    this.tonemap.material.uniforms.tBloom.value = this.bloom.texture;
    this.final = new FinalPass();
    this.taa = new TAA();
    this.ae = new EyeAdaptation();
    this.tonemap.material.uniforms.tAE = this.ae.uniform;
    this.bloom.downMat.uniforms.tAE = this.ae.uniform;
    this.vol = new Volumetrics(lightUniforms, shadowUniforms, this.taa.reproj);
    this.ssil = new SSIL();
    this.ssr = new SSR(this.taa.reproj);
    this.vel = new VelocityPass();
    this._projUnjit = new THREE.Matrix4();
    this.taa.resolve.uniforms.tVel.value = this.vel.texture;
    this.atmo.material.uniforms.tGB.value = this.sceneRT.textures[1];
    this.atmo.material.uniforms.tSSR.value = this.ssr.texture;
    this._velSkip = (o) => o === this.map?.root || o === this.sky || !!o.userData?.fx;
    this.atmo.material.uniforms.tSSIL.value = this.ssil.texture;
    this._prevVP = new THREE.Matrix4();
    this._prevPos = new THREE.Vector3(1e9, 0, 0);
    this._staticFrames = 0;
    this._dt = 0;

    const crt = new THREE.WebGLRenderTarget(1, 1, {
      type: THREE.HalfFloatType, depthBuffer: true, stencilBuffer: false,
      depthTexture: Object.assign(new THREE.DepthTexture(1, 1), { type: THREE.UnsignedIntType }),
    });
    crt.texture.name = 'rp.composer';
    this.composer = new EffectComposer(r, crt);
    this.passWorld = new WorldPass(this);
    this.passAtmo = new AtmoPass(this);
    this.passFx = new FxPass(this);
    this._fxList = [];
    // sample-safe opaque depth for soft particles (never attached while FX draw)
    // (fxDepthTexture getter below)
    this.passTAA = new TAAPass(this);
    this.passTAAOut = new TAAOutPass(this);
    this.passAE = new AEPass(this);
    this.passVM = new ViewmodelPass(this);
    this.passBloom = new BloomPass(this);
    this.passTone = new ShaderStagePass(this.tonemap.material);
    this.passSMAA = new SMAAPass();
    this.passFinal = new ShaderStagePass(this.final.material);
    for (const p of [this.passWorld, this.passAtmo, this.passFx, this.passTAA, this.passTAAOut, this.passAE, this.passVM, this.passBloom, this.passTone, this.passSMAA, this.passFinal]) this.composer.addPass(p);

    this.tinyRT = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType });

    this._applyCvars(true);
    this.setQuality(World.quality || 'high');
    this.resize();
    addEventListener('resize', () => this.resize());
    World.on('cvar', (e) => this._onCvar(e?.name));
    World.on('spawn', () => { this._matsDirty = true; });
  }

  /** Top-level transparent-FX objects (userData.fx, not lights) for the post-atmosphere pass. */
  _collectFx() {
    const out = this._fxList; out.length = 0;
    const ch = this._scene.children;
    for (let i = 0; i < ch.length; i++) {
      const o = ch[i];
      if (o.visible && o.userData?.fx && !o.isLight) out.push(o);
    }
    return out;
  }

  /** Sample-safe opaque scene depth for soft particles (never attached while FX draw). */
  get fxDepthTexture() { return this.sceneRT.depthTexture; }

  get scene() { return this._scene; }
  get camera() { return this._camera; }
  get viewScene() { return this._viewScene; }
  get viewCamera() { return this._viewCamera; }
  get anisotropy() { return Math.min(this.q.aniso, this.renderer.capabilities.getMaxAnisotropy()); }

  // ---- quality ------------------------------------------------------------------------
  setQuality(q) {
    if (!QUALITY[q]) q = 'high';
    this.quality = q;
    this.q = QUALITY[q];
    World.quality = q;
    // the preset owns the next-gen stage cvars (still live-tweakable afterwards)
    for (const [k, v] of Object.entries(this.q.cv)) World.cvar[k] = v;
    // the look preset (r_style) wins over the quality preset for the switches it owns
    { const sc = styleCvars(World.cvar.r_style); for (const k of Object.keys(this.q.cv)) if (k in sc && k in STYLE_KEYS) World.cvar[k] = sc[k]; }
    if (this.tonemap) this._applyCvars(false);
    const changed = this.shadows.setQuality(q);
    this.gi.setQuality(q);
    this.gtao.setScale(this.software ? Math.min(0.5, this.q.ao) : this.q.ao);
    this.aoOn = (World.cvar.r_ao ?? 1) > 0 && (World.cvar.ao_intensity ?? 1) > 0;
    if (changed) this._recompileAll();
    this.resize();
    if (this.map) { this._giDirty = true; this._applyAniso(this.map.root); }
  }

  _recompileAll() {
    const bump = (o) => {
      const mats = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
      for (const m of mats) if (m.userData?.rpPatched) m.needsUpdate = true;
    };
    this._scene.traverse(bump);
    this._viewScene.traverse(bump);
  }

  resize(w = innerWidth, h = innerHeight) {
    const r = this.renderer;
    const pr = Math.min(typeof devicePixelRatio === 'number' ? devicePixelRatio : 1, this.q.pr);
    const prr = this.q.pr < 1 ? this.q.pr : pr;
    r.setPixelRatio(prr);
    r.setSize(w, h, false);
    this.canvas.style.width = w + 'px';
    this.canvas.style.height = h + 'px';
    this._camera.aspect = this._viewCamera.aspect = w / h;
    this._camera.updateProjectionMatrix();
    this._viewCamera.updateProjectionMatrix();
    const W = Math.max(1, Math.round(w * prr)), H = Math.max(1, Math.round(h * prr));
    this.sceneRT.setSize(W, H);
    fitDepth(this.sceneRT);
    this.gtao.setSize(W, H);
    this.ssil.setSize(this.gtao.w, this.gtao.h);
    this.atmo.material.uniforms.tSSIL.value = this.ssil.texture;
    this.taa.setSize(W, H);
    this.vel.setSize(W, H);
    this.taa.resolve.uniforms.tVel.value = this.vel.texture;
    this.ssr.setSize(W, H, 0.5);
    this.atmo.material.uniforms.tSSR.value = this.ssr.texture;
    this._sizeVol();
    this.composer.setPixelRatio(prr);
    this.composer.setSize(w, h);
    fitDepth(this.composer.renderTarget1);
    fitDepth(this.composer.renderTarget2);
    const a = this.atmo.material.uniforms;
    a.uAOTexel.value.set(1 / this.gtao.w, 1 / this.gtao.h);
    a.uAOHalf.value = this.gtao.scale < 0.99 ? 1 : 0;
    this.tonemap.material.uniforms.uAspect.value.set(w / Math.max(w, h) * 1.6, h / Math.max(w, h) * 1.6);
    this.size = { w, h, W, H };
  }

  _sizeVol() {
    if (!this.size && !this.sceneRT) return;
    const W = this.sceneRT.width, H = this.sceneRT.height;
    const full = (World.cvar.r_volumetric ?? 0) >= 2;
    let sc = full ? this.q.volScale : 0.25;
    if (this.software) sc = Math.min(sc, 0.25);
    this.vol.setSize(W, H, sc);
    this.vol.material.uniforms.uSteps.value = full ? this.q.volSteps : 8;
    this.atmo.material.uniforms.uVolTexel.value.set(1 / this.vol.w, 1 / this.vol.h);
  }

  // AO + screen-space bounce + volumetric sun: everything that reads the opaque world frame
  _worldExtras(renderer, which = 31) {
    const taaOn = this.passTAA.enabled;
    if (which & 16) {
      if (taaOn && this._velOn) this.vel.render(renderer, this._scene, this._camera, this.sceneRT, this._velSkip);
      else this.vel.has = false;
      this.taa.resolve.uniforms.uVelOn.value = this.vel.has ? 1 : 0;
    }
    if (this.aoOn && (which & 1)) this.gtao.render(renderer, this.sceneRT.depthTexture, this._camera);
    if (this._ssilOn && (which & 2)) this.ssil.render(renderer, this.gtao.depthTexture, this.sceneRT.texture, this._camera);
    if (this._volOn && this.map && (which & 4)) this.vol.render(renderer, this.sceneRT.depthTexture);
    if (this._ssrOn && this.map && (which & 8)) {
      const hist = taaOn && this.taa.valid;
      this.ssr.render(renderer, this.sceneRT.depthTexture, this.sceneRT.textures[1],
        hist ? this.taa.texture : this.sceneRT.texture, hist, this._camera, this._projUnjit);
    }
  }

  // ---- map / lighting -----------------------------------------------------------------
  async setMap(map) {
    this.map = map;
    const t0 = performance.now();
    if (map.sun?.dir) this.sunDir.copy(map.sun.dir).negate().normalize();
    if (map.sun?.color) this.sunColor.copy(map.sun.color);
    this.mapSunDir = this.sunDir.clone(); this.mapSunColor = this.sunColor.clone();
    this._sunLook();
    if (map.sun?.intensity) this.sunBase = map.sun.intensity;
    if (map.fog?.color) {
      // haze tint relative to a neutral cream so the map can push it warmer/cooler
      const ref = new THREE.Color(0xd8c8a8);
      this.fogTint.setRGB(map.fog.color.r / ref.r, map.fog.color.g / ref.g, map.fog.color.b / ref.b);
    }
    // shadow flags: if the map manages castShadow itself, respect it; otherwise everything
    // opaque casts. (Receiving is unconditional in the patched shaders.)
    let managed = false;
    map.root.traverse((o) => { if (o.isMesh && o.castShadow) managed = true; });
    map.root.traverse((o) => {
      if (!o.isMesh) return;
      o.receiveShadow = true;
      if (managed) return;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      const opaque = mats.every((m) => m && !m.transparent && m.colorWrite !== false);
      if (opaque && !o.userData?.noShadow) o.castShadow = true;
    });
    setupTree(map.root, false);
    this._applyAniso(map.root);
    this.shadows.staticRoot = map.root;
    this.shadows.invalidate();
    this._placeLamps(map.root);
    this.bounds = GIVolume.bounds(map);
    this.shadows.setBounds(this.bounds);
    this._applySun();
    this.env.update();
    this._scene.environment = this.env.texture;
    this._scene.environmentIntensity = 0.6;
    this._viewScene.environment = this.env.texture;
    this._viewScene.environmentIntensity = 0.5;
    this._bakeGI();
    Dbg.log('[renderer] setMap', Math.round(performance.now() - t0), 'ms', this.gi.stats);
  }

  // Hanging lamps (bright emissive meshes in the map) get a warm pooled point light each.
  // Created once per map, max 8, so the scene's light count (and every program) never changes.
  _placeLamps(root) {
    for (const l of this.lamps || []) l.parent?.remove(l);
    this.lamps = [];
    const cells = new Map(), v = new THREE.Vector3();
    root.updateMatrixWorld(true);
    root.traverse((o) => {
      const m = o.material;
      if (!o.isMesh || Array.isArray(m) || !m?.emissive || (m.emissiveIntensity ?? 0) < 3) return;
      const pos = o.geometry?.attributes?.position;
      if (!pos) return;
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld);
        const k = `${Math.floor(v.x / 64)},${Math.floor(v.y / 64)},${Math.floor(v.z / 64)}`;
        let c = cells.get(k);
        if (!c) cells.set(k, (c = { p: new THREE.Vector3(), n: 0, lo: Infinity }));
        c.p.add(v); c.n++; c.lo = Math.min(c.lo, v.y);
      }
    });
    // merge neighbouring cells into lamps
    const lamps = [];
    for (const c of cells.values()) {
      c.p.multiplyScalar(1 / c.n);
      const near = lamps.find((L) => L.p.distanceTo(c.p) < 96);
      if (near) { near.p.lerp(c.p, c.n / (near.n + c.n)); near.n += c.n; near.lo = Math.min(near.lo, c.lo); }
      else lamps.push({ p: c.p.clone(), n: c.n, lo: c.lo });
    }
    for (const L of lamps.slice(0, 8)) {
      const light = new THREE.PointLight(0xffc98f, 9000, 220, 2);
      light.position.set(L.p.x, L.lo - 6, L.p.z);
      light.castShadow = false;
      light.userData.rpSkip = true;
      this._scene.add(light);
      this.lamps.push(light);
    }
  }

  _sunE() { return this.sunBase * (World.cvar.sun_intensity ?? 1); }

  _applyVolSun() {
    if (!this.vol) return;
    const c = World.cvar, V = this.vol.material.uniforms;
    V.uSunDir.value.copy(this.sunDir);
    V.uSunCol.value.copy(this.sunColor).multiplyScalar(this._sunE());
    V.uDens.value.set(c.vol_density, 1 / 500, this.bounds ? this.bounds.min.y : 0, c.vol_enclosed);
  }

  /** r_style / look cvars: sun elevation, azimuth and late-afternoon colour over the map sun. */
  _sunLook() {
    if (!this.mapSunDir) return;
    const c = World.cvar, d = this.mapSunDir;
    let az = Math.atan2(d.z, d.x) + THREE.MathUtils.degToRad(c.sun_azimuth || 0);
    let el = Math.asin(THREE.MathUtils.clamp(d.y, -1, 1));
    if (c.sun_elevation > 0) el = THREE.MathUtils.degToRad(c.sun_elevation);
    this.sunDir.set(Math.cos(el) * Math.cos(az), Math.sin(el), Math.cos(el) * Math.sin(az)).normalize();
    this.sunColor.copy(this.mapSunColor).lerp(_warmSun, THREE.MathUtils.clamp(c.sun_warm || 0, 0, 1));
  }

  /** The value a look (default: the current r_style) gives one cvar, e.g. 'cl_charmodel'. */
  styleValue(name, style = World.cvar.r_style) { return styleCvars(style)[name]; }

  /** Switch the whole-game look (r_style): sets the cvars the style implies, nothing else. */
  applyStyle(style) {
    const set = (typeof window !== 'undefined' && window.cv) || World.cvar;
    const sc = styleCvars(style);
    this._styling = true;
    // a cvar given explicitly in the URL (?cl_charmodel=human, ?fog_density=2 ...) always wins
    const url = (k) => { try { return World.params?.get?.(k) != null; } catch { return false; } };
    try { for (const [k, v] of Object.entries(sc)) if (k in World.cvar && World.cvar[k] !== v && !url(k)) set[k] = v; }
    finally { this._styling = false; }
    this._onCvar('sun_elevation');
  }

  _applySun() {
    const E = this._sunE();
    const sky = 1.3 * (World.cvar.sky_intensity ?? 1);
    setSkyParams({ sunDir: this.sunDir, sunColor: this.sunColor, E, sky });
    this.shadows.setSun(this.sunDir, this.sunColor, E);
    const u = skyUniforms;
    // fallback ambient (GI off / unpatched materials)
    const skyE = new THREE.Color().copy(u.rpSkyZenith.value).lerp(u.rpSkyHorizon.value, 0.5).multiplyScalar(Math.PI * 0.85);
    const gndE = this.sunColor.clone().multiplyScalar(E * 0.42 * 0.45 * this.sunDir.y);
    lightUniforms.rpAmbSky.value.copy(skyE);
    lightUniforms.rpAmbGround.value.copy(gndE).add(skyE.clone().multiplyScalar(0.25));
    this.hemi.color.copy(skyE); this.hemi.groundColor.copy(lightUniforms.rpAmbGround.value); this.hemi.intensity = 1;
    this.vmHemi.color.copy(skyE); this.vmHemi.groundColor.copy(lightUniforms.rpAmbGround.value); this.vmHemi.intensity = 1;
    this.vmSun.color.copy(this.sunColor); this.vmSun.intensity = E;
    this._applyVolSun();
  }

  _primeShadows() {
    // one throwaway render populates every shadow map (static cascade included)
    this.shadows.lights[STATIC_SLOT].shadow.needsUpdate = true;
    this._camera.updateMatrixWorld();
    this.shadows.update(this._camera);
    const r = this.renderer;
    const prev = r.getRenderTarget();
    r.setRenderTarget(this.tinyRT);
    r.render(this._scene, this._camera);
    r.setRenderTarget(prev);
  }

  _bakeGI() {
    this._giDirty = false;
    if (!this.map) return;
    try {
      this._primeShadows();
      const st = this.shadows.lights[STATIC_SLOT].shadow;
      const E = this._sunE();
      const u = skyUniforms;
      const guess = new THREE.Color().copy(u.rpSkyZenith.value).lerp(u.rpSkyHorizon.value, 0.5).multiplyScalar(Math.PI * 0.55)
        .add(this.sunColor.clone().multiplyScalar(E * 0.12));
      const cam = st.camera;
      this.gi.bake({
        map: this.map, bounds: this.bounds,
        sunMat: st.matrix, sunDepth: st.map.depthTexture, sunBias: 6 / (cam.far - cam.near),
        sunE: this.sunColor.clone().multiplyScalar(E), bounce: 0.6 * (World.cvar.bounce_intensity ?? 1),
        openSkyGuess: guess, skySat: 0.35, bounceSat: 1.35,
      });
      lightUniforms.rpGIOn.value = (World.cvar.r_gi ?? 1) > 0 ? 1 : 0;
    } catch (e) {
      console.warn('[renderer] GI bake failed, using flat ambient', e);
      lightUniforms.rpGIOn.value = 0;
    }
  }

  _applyAniso(root) {
    const a = this.anisotropy;
    const seen = new Set();
    root.traverse((o) => {
      const mats = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
      for (const m of mats) for (const k of ['map', 'normalMap', 'roughnessMap', 'aoMap']) {
        const t = m[k];
        if (!t || seen.has(t)) continue;
        seen.add(t);
        if (t.isRenderTargetTexture || t.anisotropy === a) continue;
        const img = t.image;
        if (!img || !(img.data || img.width)) continue;
        t.anisotropy = a;
        t.needsUpdate = true;
      }
    });
  }

  /** Hook any material added after load (characters, props, FX). */
  setupMaterial(m, viewmodel = false) { return setupMaterial(m, viewmodel); }

  /** CPU ambient irradiance at a point (for FX/HUD tinting). */
  ambientAt(pos, n = _v2.set(0, 1, 0), out) { return this.gi.ambientAt(pos, n, out); }

  // ---- cvars ----------------------------------------------------------------------------
  _onCvar(name) {
    if (!name || !(name in CV)) return;
    this._cvarEpoch = (this._cvarEpoch || 0) + 1;
    if (name === 'r_style') { this.applyStyle(World.cvar.r_style); return; }
    if (name === 'sun_elevation' || name === 'sun_azimuth' || name === 'sun_warm') {
      if (this._styling) return;   // applyStyle re-applies the sun once at the end
      this._sunLook();
      this._applySun();
      if (this.map) { this.env.update(); this._giDirty = true; this.shadows.invalidate(); }
    } else if (name === 'sun_intensity' || name === 'sky_intensity') {
      this._applySun();
      if (this.map) { this.env.update(); this._giDirty = true; }
    } else if (name === 'bounce_intensity') this._giDirty = true;
    else if (name === 'r_gi') lightUniforms.rpGIOn.value = World.cvar.r_gi > 0 && this.gi.ready ? 1 : 0;
    else if (name === 'saturation' || name === 'contrast' || name === 'highlights' || name === 'white_knee' || name === 'grade_shadow_warm' || name === 'grade_lift') this._buildLUT();
    else if (name === 'shadow_bias') this.shadows.setBias(World.cvar.shadow_bias);
    else if (name === 'fov') { this._camera.fov = vfov(World.cvar.fov); this._camera.updateProjectionMatrix(); }
    else if (name === 'r_volumetric') this._sizeVol();
    else if (name === 'r_taa') this.taa.valid = false;
    this._applyCvars(false);
  }

  _applyCvars(init) {
    const c = World.cvar;
    this.renderer.toneMappingExposure = c.exposure;
    const T = this.tonemap.material.uniforms;
    T.uExposure.value = c.exposure;
    T.uBloom.value = c.r_bloom ? c.bloom_strength : 0;
    T.uVignette.value = c.vignette;
    T.uTonemap.value = c.r_tonemap;
    const w = c.warmth;
    T.uWB.value.set(1 + 0.08 * w, 1 + 0.01 * w, 1 - 0.08 * w);
    this.bloom.threshold = c.bloom_threshold;
    this.bloom.exposure = c.exposure;
    this.passBloom.enabled = !!c.r_bloom;
    this.gtao.radius = c.ao_radius;
    this.gtao.power = Math.max(0.01, c.ao_intensity);
    this.aoOn = c.r_ao > 0 && c.ao_intensity > 0;
    const A = this.atmo.material.uniforms;
    A.uAOOn.value = this.aoOn ? 1 : 0;
    A.uFog.value.x = 0.8e-4 * c.fog_density;
    A.uFogTint.value.copy(this.fogTint);
    A.uOchre.value = THREE.MathUtils.clamp(c.fog_ochre || 0, 0, 1);
    A.uFogStart.value = c.fog_start || 0;
    A.uSkyDust.value = c.sky_dust || 0;
    lightUniforms.rpSurfDust.value = c.surface_dust || 0;
    A.uDebug.value = c.r_debugview === 4 ? 1 : (c.r_postdebug | 0);
    // next-gen stages
    const taaOn = c.r_taa > 0;
    this.passTAA.enabled = taaOn;
    this.passTAAOut.enabled = taaOn || c.r_motionblur > 0;
    const O = this.taa.out.uniforms;
    O.uSharpen.value = taaOn ? c.r_taa_sharpen : 0;
    O.uBlur.value = c.r_motionblur;
    this.taa.resolve.uniforms.uFeedback.value = c.r_taa_feedback;
    const aeOn = c.r_autoexposure > 0 ? 1 : 0;
    this.passAE.enabled = !!aeOn;
    this.tonemap.material.uniforms.uAEOn.value = aeOn;
    this.bloom.downMat.uniforms.uAEOn.value = aeOn;
    if (aeOn && !this._aeWasOn) this.ae.snap = true;
    this._aeWasOn = aeOn;
    const P = this.ae.params;
    P.uRef.value = c.ae_ref; P.uStrength.value = c.ae_strength; P.uMin.value = c.ae_min; P.uMax.value = c.ae_max;
    P.uUp.value = c.ae_speed_up; P.uDown.value = c.ae_speed_down;
    this._volOn = c.r_volumetric > 0 && c.vol_intensity > 0;
    this._ssilOn = c.r_ssil > 0 && c.ssil_intensity > 0 && this.aoOn;
    this.ssil.radius = c.ssil_radius;
    this.ssil.depthReject = c.ssil_depth_reject;
    A.uVolOn.value.set(this._volOn ? 1 : 0, this._ssilOn ? 1 : 0, c.ssil_intensity, c.vol_intensity);
    this._ssrOn = c.r_ssr > 0;
    this._velOn = c.r_velocity > 0;
    A.uSSR.value.set(this._ssrOn ? 1 : 0, this._scene.environmentIntensity ?? 0.6);
    const S = this.ssr.material.uniforms;
    S.uMaxRough.value = c.ssr_max_roughness; S.uMaxDist.value = c.ssr_distance; S.uSteps.value = this.q?.ssrSteps || 16;
    this.vol.material.uniforms.uDynCasters.value = c.vol_dynamic > 0 ? 1 : 0;
    this.vol.material.uniforms.uShaft.value = c.vol_shafts;
    this.vol.material.uniforms.uCanyon.value = c.vol_canyon ?? 24;
    this.vol.material.uniforms.uCanyonGate.value = c.vol_canyon_gate ?? 0.3;
    A.uCS.value.x = c.r_contactshadows > 0 ? 1 : 0;
    A.uCS.value.y = c.cs_length;
    A.uAODirect.value = c.ao_direct;
    A.uSkySat.value = c.sky_saturation;
    if (this.tonemap) this.tonemap.material.uniforms.uToe.value = c.amb_floor;
    this.ae.params.uDamp.value = c.ae_overshoot;
    this._applyVolSun();
    lightUniforms.rpDebug.value = c.r_debugview !== 4 ? c.r_debugview : 0;
    shadowUniforms.rpShadowOn.value = c.r_shadows ? 1 : 0;
    lightUniforms.rpWallGrad.value = c.r_wallgrad;
    lightUniforms.rpSkyFill.value = c.r_skyfill;
    lightUniforms.rpClothT.value = c.cloth_transmission;
    lightUniforms.rpAlbFloor.value = c.albedo_floor;
    this.shadows.setPCSS(c.r_pcss > 0 && c.r_shadows && taaOn ? c.sun_penumbra : 0);
    this.passSMAA.enabled = !!c.r_smaa;
    this.final.material.uniforms.uGrain.value = c.grain;
    if (init) {
      this._buildLUT();
      this._camera.fov = vfov(c.fov);
      this._camera.updateProjectionMatrix();
    }
  }

  _buildLUT() {
    const c = World.cvar;
    const lut = buildGradeLUT({
      contrast: c.contrast, saturation: c.saturation,
      shadowTint: [-0.010, 0.0, 0.012].map((v, i) => v + ([0.034, 0.012, -0.026][i] - v) * (c.grade_shadow_warm || 0)),
      highlightTint: [0.028, 0.012, -0.028],
      lift: c.grade_lift ?? 0.004, gain: 1.0, highlights: c.highlights, shoulder: c.white_knee,
    });
    this.tonemap.setLUT(lut, 32);
  }

  // ---- per frame ----------------------------------------------------------------------
  _updateViewmodelLighting(dt) {
    const cam = this._camera, vc = this._viewCamera;
    vc.updateMatrixWorld();
    // rotation taking viewScene-world vectors to world: R_cam * R_vc^-1
    cam.getWorldQuaternion(_q);
    vc.getWorldQuaternion(_q2).invert();
    const rot = _q.multiply(_q2);
    lightUniforms.rpVMRot.value.setFromMatrix4(_m4.makeRotationFromQuaternion(rot));
    cam.getWorldPosition(lightUniforms.rpVMPos.value);
    // sun direction in viewScene space
    _q3.copy(rot).invert();
    _v.copy(this.sunDir).applyQuaternion(_q3);
    this.vmSun.position.copy(_v).multiplyScalar(100);
    this.vmSun.target.position.set(0, 0, 0);
    // key light from upper-left of the view
    vc.getWorldQuaternion(_q2);
    this.vmKey.position.set(-0.55, 0.65, 0.5).applyQuaternion(_q2).multiplyScalar(100);
    // sun visibility at the eye (one ray per frame, smoothed)
    const col = World.collision;
    let vis = 1;
    if (col?.rayTrace && this.map) {
      _v.copy(lightUniforms.rpVMPos.value);
      _v2.copy(_v).addScaledVector(this.sunDir, 6000);
      const tr = col.rayTrace(_v, _v2, 1);
      vis = tr && tr.fraction < 1 ? 0 : 1;
    }
    const k = dt > 0 ? 1 - Math.exp(-dt * 10) : 1;
    this.vmSunVis += (vis - this.vmSunVis) * k;
    lightUniforms.rpVMSun.value = this.vmSunVis;
    this.vmKey.intensity = 0.25 + 0.35 * (1 - this.vmSunVis);
  }

  render(dt = 0) {
    const r = this.renderer;
    r.info.reset();
    this.frame++;
    if (this._giDirty && this.map) this._bakeGI();
    if (this._matsDirty || this.frame % 20 === 1) {
      this._matsDirty = false;
      setupTree(this._scene, false);
      setupTree(this._viewScene, true);
    }
    const cam = this._camera;
    cam.updateMatrixWorld();
    this.shadows.update(cam);
    this.shadows.bakeRaw(r);
    // static-frame cache (harness): identical camera + scene -> skip the world pass
    const ce = cam.matrixWorld.elements, pe = cam.projectionMatrix.elements;
    const sig = ce[0] * 1.7 + ce[1] * 2.9 + ce[2] * 3.1 + ce[4] * 4.3 + ce[5] * 5.3 + ce[6] * 6.1 + ce[12] * 0.71 + ce[13] * 0.83 +
      ce[14] * 0.97 + pe[0] * 7.3 + pe[5] * 8.9 + (this.shadows.sceneHash || 0) + this._cvarEpoch * 13.7 + this.gi.epoch * 17.1 +
      (this.size?.W || 0) * 0.19 + (this.size?.H || 0) * 0.23;
    this._staticFrames = sig === this._lastSig ? this._staticFrames + 1 : 0;
    const taaOn = this.passTAA.enabled;
    // with TAA the static cache waits until the jitter sequence has converged
    this.passWorld.skip = !!World.cvar.r_static_cache && this._staticFrames > 0 && !this.profile && (!taaOn || this._staticFrames > 18);
    this._lastSig = sig;
    this._dt = dt;

    // camera cut (teleport / spectate switch): drop temporal history, snap eye adaptation
    cam.getWorldPosition(_v3);
    if (_v3.distanceToSquared(this._prevPos) > 160 * 160) {
      this.taa.valid = false; this.vol.valid = false; this.ae.snap = true;
    }
    this._prevPos.copy(_v3);

    // reprojection state shared by TAA, volumetrics and motion blur
    const R = this.taa.reproj;
    R.uNearFar.value.set(cam.near, cam.far);
    const ty = Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2) / (cam.zoom || 1);
    R.uTanHalf.value.set(ty * cam.aspect, ty);
    R.uCamWorld.value.copy(cam.matrixWorld);
    if (!this._prevValid) this._prevVP.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    R.uPrevVP.value.copy(this._prevVP);
    this.vol.material.uniforms.uCamPos.value.copy(_v3);
    this.atmo.update(cam);
    this.atmo.setSunView(this.sunDir, cam);
    this.atmo.material.uniforms.uSSR.value.y = this._scene.environmentIntensity ?? 1;
    this.taa.out.uniforms.uMaxBlur.value = 0.03 * (this.size?.W || 1000);

    // sub-pixel jitter on the world camera only (viewmodel camera stays unjittered)
    this._projUnjit.copy(cam.projectionMatrix);
    const jit = taaOn && !this.passWorld.skip;
    if (jit) {
      const j = this.taa.nextJitter(), pe2 = cam.projectionMatrix.elements;
      pe2[8] += (2 * j.x) / (this.size?.W || 1);
      pe2[9] += (2 * j.y) / (this.size?.H || 1);
      cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
    }

    skyUniforms.rpSkyTime.value += dt;
    this.final.material.uniforms.uTime.value = (this.final.material.uniforms.uTime.value + dt) % 1000;
    try {
      if (this.profile) this._profileRender(dt);
      else this.composer.render(dt);
    } finally {
      if (jit) cam.updateProjectionMatrix();
      this._prevVP.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
      this._prevValid = true;
    }
  }

  // Debug: run each pass with a GPU sync after it and record CPU-side ms (SwiftShader-safe).
  _profileRender(dt) {
    const r = this.renderer, gl = r.getContext();
    const px = new Uint8Array(4);
    this._syncRT ??= new THREE.WebGLRenderTarget(1, 1);
    const sync = () => { const prev = r.getRenderTarget(); r.setRenderTarget(this._syncRT); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); r.setRenderTarget(prev); };
    const t = {};
    const comp = this.composer;
    let now = performance.now();
    sync();
    t.pre = performance.now() - now;
    const names = ['world', 'atmo', 'fx', 'taa', 'taaout', 'ae', 'vm', 'bloom', 'tone', 'smaa', 'final'];
    // split the world pass: shadows+scene vs AO / bounce / volumetrics
    this._profSplit = true;
    comp.passes.forEach((p, i) => {
      if (!p.enabled) return;
      now = performance.now();
      p.renderToScreen = comp.isLastEnabledPass(i);
      p.render(r, comp.writeBuffer, comp.readBuffer, dt, false);
      if (p.needsSwap) comp.swapBuffers();
      sync();
      t[names[i] || i] = +(performance.now() - now).toFixed(1);
      if (i === 0) {
        this._profSplit = false;
        for (const [k, bit] of [['vel', 16], ['ao', 1], ['ssil', 2], ['vol', 4], ['ssr', 8]]) {
          now = performance.now();
          this._worldExtras(r, bit);
          sync();
          t[k] = +(performance.now() - now).toFixed(1);
        }
      }
    });
    this._profSplit = false;
    this.lastProfile = t;
  }

  async precompile() {
    setupTree(this._scene, false);
    setupTree(this._viewScene, true);
    const r = this.renderer;
    try {
      await r.compileAsync(this._scene, this._camera);
      await r.compileAsync(this._viewScene, this._viewCamera);
    } catch (e) { Dbg.warn('[renderer] compileAsync failed', e); }
    this.render(0); // warms every post shader
  }

  stats() {
    return { quality: this.quality, gi: this.gi.stats, shadowTexels: this.shadows.texels(), size: this.size };
  }
}
