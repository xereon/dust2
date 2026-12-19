// CLASSIC (pre round-6) sidearm builder, kept verbatim for cl_vmstyle "classic" (see style.js).
// Sidearms for every SIROCCO line from one parametric slide-pistol builder. Each preset is an
// original design: slide silhouette, cut pattern, grip treatment and furniture differ by maker.
//   Atlas Fennec (glock)        slab slide with fish-scale scallops, wire-bound wood grip
//   Kestrel SP-1 (usp)          wedge-nosed slide with a lightening window, stippled polymer,
//                               hexagonal-section suppressor sleeve
//   Kestrel SP-5 (fiveseven)    long low wedge slide, two-tone polymer, ribbed grip insert
//   Ondra P4 (p250)             stepped slide with a raised sight rib, checkered oxblood bakelite
//   Ondra P6 Auto (cz75)        P4 frame with a long slide, compensator stub, select lever
//   Ferro Ponente Pair (dualberettas) rounded-top blued slides, walnut grips, lanyard ring
//   Ferro Tramontana (deagle)   heavy pistol: tall slide with a ventilated top rib, ported
//                               compensator block, walnut-and-steel grip
//   Kestrel Arc Stunner (taser) boxy polymer stunner with an amber cartridge and prongs
// Profiles in (u, v): u from the slide rear toward the muzzle, v up from the bore.
import * as G from './geo.js';

const { side, cross, lathe, cyl, box, sphere, torus, deform } = G;
const DEG = Math.PI / 180;

/** Grip profile: top from (u0..u1) at v0 raking back by `ang` deg over length L. */
function gripPts(u0, u1, v0, L, ang, o = {}) {
  const t = Math.tan(ang * DEG);
  const back = (y) => u0 - (v0 - y) * t, front = (y) => u1 - (v0 - y) * t;
  const yb = v0 - L;
  const pts = [[u0 - 0.05, v0], [u1, v0]];
  if (o.grooves) {
    const n = o.grooves;
    for (let i = 1; i <= n * 2; i++) { const y = v0 - 0.55 - (i / (n * 2)) * (L - 0.9); pts.push([front(y) + (i % 2 ? -0.1 : 0.06), y, 0.25]); }
  } else pts.push([front(v0 - L * 0.4) + (o.belly || 0.04), v0 - L * 0.4, 0.5]);
  pts.push([front(yb) + 0.05, yb, 0.18], [back(yb) - 0.12, yb, 0.2]);
  pts.push([back(v0 - L * 0.55) - (o.palm || 0.12), v0 - L * 0.55, 0.6]);
  if (o.beaver) pts.push([u0 - 0.35, v0 + 0.05, 0.2]);
  return pts;
}

// Shared hand layout for two-handed pistol grips. gripTop = (u, v) of the grip top centre.
export function pistolCfg({ gripTop, ang, width = 1.2, slideTravel = 1.2 }) {
  const [gu, gv] = gripTop;
  const a = ang * DEG;
  const across = [0, -Math.cos(a), Math.sin(a)];
  const hw = width / 2;
  const at = (dy) => [gu - dy * Math.tan(a), gv - dy];
  const [ru, rv] = at(1.25), [lu, lv] = at(2.05);
  return {
    hands: {
      R: { p: [hw * 0.75 + 0.3, rv, -(ru - 1.2)], across, palm: [-0.82, 0, -0.57], pose: 'trigger' },
      L: { p: [-(hw + 0.55), lv - 0.1, -(lu - 0.15)], across, palm: [0.9, -0.05, -0.42], pose: 'wrap' },
      magGrab: { p: [-0.9, gv - 5.2, -(gu - 1.3)], across: [0, 0, 1], palm: [0.8, 0.5, 0], pose: 'cup' },
    },
    slideTravel,
  };
}

/** Slide cross-section by style. */
function slideSection(style, W, vb, vt) {
  if (style === 'round') return [[-W / 2, vb], [W / 2, vb], [W / 2, vt - 0.32, 0.05], [W / 2 - 0.06, vt - 0.08, 0.22], [0, vt, 0.3], [-W / 2 + 0.06, vt - 0.08, 0.22], [-W / 2, vt - 0.32, 0.05]];
  if (style === 'wedge') return [[-W / 2, vb, 0.05], [W / 2, vb, 0.05], [W / 2, vt - 0.42, 0.08], [W / 2 - 0.24, vt, 0.08], [-W / 2 + 0.24, vt, 0.08], [-W / 2, vt - 0.42, 0.08]];
  if (style === 'step') return [[-W / 2, vb, 0.05], [W / 2, vb, 0.05], [W / 2, vt - 0.2, 0.05], [W / 2 - 0.12, vt - 0.12, 0.03], [W / 2 - 0.12, vt, 0.06], [-W / 2 + 0.12, vt, 0.06], [-W / 2 + 0.12, vt - 0.12, 0.03], [-W / 2, vt - 0.2, 0.05]];
  return [[-W / 2, vb, 0.05], [W / 2, vb, 0.05], [W / 2, vt, 0.14], [-W / 2, vt, 0.14]];   // slab
}

/**
 * o: { L, H, W, style ('slab'|'wedge'|'step'|'round'), slide, frame, grip (materials), ang, gripL,
 * gripW, grooves, tg ('square'|'round'), cuts ('scallops'|'slots'|'ribs'|'none'), window (slide
 * lightening window), rib (top rib mat), comp (compensator length), bx (barrel past the slide),
 * hammer, rail, wire (grip wrap mat), panel (grip panel mat), sup (suppressor length), travel }
 */
export function buildSidearm(b, o) {
  const D = b.detail;
  const L = o.L, Hh = o.H ?? 1.1, W = o.W ?? 0.95, style = o.style || 'slab';
  const vb = -0.38, vt = vb + Hh;
  // nose: wedge slides taper in plan at the front, slab slides get a chamfered nose
  const nose = style === 'wedge' ? 1.2 : style === 'round' ? 0.5 : 0.35;
  // ---------------- slide ----------------
  b.part('slide', [0, 0, 0]);
  const sl = cross(slideSection(style, W, vb, vt), L, { u0: 0, bevel: 0.075, bseg: 3, cseg: 6 });
  b.add(o.slide, deform(sl, (v) => {
    const u = -v.z;
    if (u > L - nose) {
      const k = (u - (L - nose)) / nose;
      if (style === 'wedge') { v.y = vb + (v.y - vb) * (1 - 0.32 * k * k); v.x *= 1 - 0.08 * k; }
      else v.y = vb + (v.y - vb) * (1 - 0.12 * k * k);
    }
    if (u < 0.25 && style !== 'round') v.y -= Math.max(0, v.y - (vt - 0.1)) * (1 - u / 0.25) * 0.8;   // rear chamfer
  }, 30));
  if (o.window && D) {
    // lightening window ahead of the ejection port: dark recess with the barrel visible
    b.add('blued', box(W * 0.5, 0.04, L * 0.2, { r: 0.04 }), { p: [0, vt - 0.01, -(L * 0.74)], c: 0x404040 });
    b.add('steel', cyl(0.22, 0.22, L * 0.18, 14, { u0: L * 0.65 }), { p: [0, vt - 0.3, 0] });
  }
  if (o.rib) {
    // raised ventilated sight rib along the top
    b.add(o.rib, side([[0.4, vt - 0.02], [L - 0.3, vt - 0.02], [L - 0.3, vt + 0.16], [0.4, vt + 0.16]], 0.38, { r: 0.04, bevel: 0.03 }));
    if (D) for (let u = 1.2; u < L - 0.8; u += 0.45) b.add(o.rib, box(0.4, 0.1, 0.18, { r: 0.03 }), { p: [0, vt + 0.07, -u], c: 0x505050 });
  }
  if (D) {
    // serrations as sculpted relief in the slide's own metal (no dark decals): rows of bevelled
    // ridges proud of the flank; 'slots' rake them forward, 'scallops' make them short and round
    const cuts = o.cuts || 'ribs';
    if (cuts !== 'none') {
      // angled grooves: thin raked fins with deep V gaps between them (light falls into the
      // gaps, so they read as cut grooves); 'scallops' = shorter, fewer, wider-spaced cuts
      const rake = cuts === 'slots' ? -28 : cuts === 'scallops' ? -36 : -18;
      const n = cuts === 'scallops' ? 7 : 10, pitch = cuts === 'scallops' ? 0.16 : 0.11;
      const hgt = cuts === 'scallops' ? Hh * 0.5 : Hh * 0.62;
      const fin = G.deform(box(0.06, hgt, 0.07, { r: 0.012, bseg: 2 }), (v) => { v.z *= 1 - 0.55 * Math.max(0, v.x / 0.03); }, 40);
      const rows = (u0, cnt) => { for (let i = 0; i < cnt; i++) for (const sx of [1, -1]) b.add(o.slide, fin, { p: [sx * (W / 2 + 0.005), vb + Hh * 0.47, -(u0 + i * pitch)], r: [rake, 0, 0], s: [sx, 1, 1], c: 0xe0e0e0 }); };
      rows(0.28, n);
      if (cuts !== 'scallops') rows(L - 1.35, 6);
    }
    // ejection port (right) with the barrel hood inside + lit rim
    const p0 = L * 0.34, p1 = L * 0.56;
    b.add('blued', side([[p0, vt - 0.02], [p1, vt - 0.02], [p1, vt - 0.55], [p0, vt - 0.55]], 0.03, { x: W / 2 - 0.01, bevel: 0.01 }), { c: 0x3a3a3a });
    b.add('steel', side([[p0 + 0.05, vt - 0.05], [p1 - 0.05, vt - 0.05], [p1 - 0.05, vt - 0.3], [p0 + 0.05, vt - 0.3]], 0.3, { x: W / 2 - 0.1, bevel: 0.02 }), { c: 0xb0b0b0 });
    b.add(o.slide, side([[p0 - 0.03, vt], [p1 + 0.03, vt], [p1 + 0.03, vt - 0.58], [p0 - 0.03, vt - 0.58]], 0.05,
      { x: W / 2 + 0.012, bevel: 0.015, r: 0.04, holes: [[[p0, vt - 0.03], [p1, vt - 0.03], [p1, vt - 0.54], [p0, vt - 0.54]]] }), { c: 0xd0d0d0 });
    // sights: rear notch block + front blade; tritium / painted dots
    const top = vt + (o.rib ? 0.16 : 0);
    b.add(o.sightMat || 'steel', side([[0.12, top], [0.62, top], [0.56, top + 0.22], [0.18, top + 0.22]], 0.7, { r: 0.03, bevel: 0.02 }), { c: 0x5a5a5a });
    for (const sx of [-0.2, 0.2]) b.add(o.sightMat || 'steel', box(0.2, 0.12, 0.42, { r: 0.03 }), { p: [sx, top + 0.27, -0.37], c: 0x5a5a5a });
    b.add(o.sightMat || 'steel', side([[L - 0.55, top], [L - 0.25, top], [L - 0.28, top + 0.22], [L - 0.5, top + 0.22]], 0.14, { r: 0.03 }), { c: 0x5a5a5a });
    const dot = o.tritium ? 'tritium' : o.dot || 'paint_white';
    b.add(dot, cyl(0.04, 0.04, 0.02, 8, { u0: L - 0.53 }), { p: [0, top + 0.14, 0] });
    if (!o.singleDot) for (const sx of [-0.22, 0.22]) b.add(dot, cyl(0.032, 0.032, 0.02, 8, { u0: 0.11 }), { p: [sx, top + 0.13, 0] });
    if (o.selector) b.add('steel', side([[0.4, vb + 0.35], [0.9, vb + 0.35], [0.9, vb + 0.55], [0.4, vb + 0.55]], 0.08, { x: -W / 2 - 0.03, r: 0.05 }));
    // maker's stamp panel (left flank): a slightly raised plate
    b.add(o.slide, side([[L * 0.55, vb + 0.25], [L * 0.85, vb + 0.25], [L * 0.85, vb + 0.5], [L * 0.55, vb + 0.5]].map((p) => [...p, 0.05]), 0.02, { x: -W / 2 - 0.005, bevel: 0.008 }), { c: 0xe0e0e0 });
  }
  b.part('body');
  // barrel crown / compensator
  const bx = o.bx ?? 0.05;
  b.add('steel', lathe([[0.2, L - 0.3], [0.26, L - 0.2], [0.26, L + bx], [0.14, L + bx + 0.02], [0.14, L - 0.1]], 16), { c: 0xaaaaaa });
  b.add('dark', cyl(0.14, 0.14, 0.05, 12, { u0: L + bx - 0.06 }));
  let muzzleU = L + bx + 0.02;
  if (o.comp) {
    // ported compensator block bolted under the slide nose
    const c0 = L - 0.05, c1 = L + o.comp;
    b.add(o.compMat || o.frame, side([[c0, vt - 0.05], [c1 - 0.15, vt - 0.1], [c1, vt - 0.35], [c1, vb - 0.15], [c0, vb - 0.2]], W * 1.02, { r: 0.1, bevel: 0.06 }));
    if (D) for (let i = 0; i < 3; i++) b.add(o.compMat || o.frame, box(0.32, 0.08, 0.22, { r: 0.04 }), { c: 0x404040, p: [0, vt - 0.08, -(c0 + 0.35 + i * (o.comp - 0.3) / 3)] });
    b.add('dark', cyl(0.2, 0.2, 0.05, 12, { u0: c1 - 0.02 }));
    muzzleU = c1 + 0.02;
  }
  // ---------------- frame ----------------
  const fb = vb - (o.frameH ?? 0.5);
  const fL = o.frameL ?? L - 0.25;
  b.add(o.frame, side([[0.55, vb + 0.02], [fL, vb + 0.02], [fL, vb - 0.15], [fL - 0.15, fb], [2.0, fb], [0.55, fb + 0.1]], W * 0.96, { r: 0.07, bevel: 0.06 }));
  if (o.rail && D) {
    b.add(o.frame, cross([[-0.33, 0], [0.33, 0], [0.33, 0.12], [-0.33, 0.12]], 1.3, { u0: fL - 1.55, bevel: 0.02 }), { p: [0, fb - 0.12, 0] });
    for (let i = 0; i < 3; i++) b.add(o.frame, box(0.68, 0.05, 0.12, { r: 0.02 }), { p: [0, fb - 0.12, -(fL - 1.3 + i * 0.4)], c: 0x606060 });
  }
  // trigger guard
  const tg0 = o.tg0 ?? 1.9, tg1 = o.tg1 ?? 4.1, tgb = fb - 0.95;
  const sq = o.tg === 'square';
  b.add(o.frame, side([[tg0, fb + 0.05], [tg1, fb + 0.05], [tg1 + 0.05, fb - 0.2], [tg1 - (sq ? 0.02 : 0.35), tgb, sq ? 0.15 : 0.4], [tg0 + 0.35, tgb, 0.2], [tg0, fb - 0.6]], 0.42,
    { r: 0.1, bevel: 0.05, holes: [[[tg0 + 0.28, fb - 0.08], [tg1 - 0.2, fb - 0.08], [tg1 - (sq ? 0.24 : 0.5), tgb + 0.17, sq ? 0.1 : 0.3], [tg0 + 0.5, tgb + 0.18, 0.15], [tg0 + 0.25, fb - 0.55]]] }));
  // ---------------- grip ----------------
  const ang = o.ang ?? 20, gL = o.gripL ?? 4.0, gW = o.gripW ?? 1.12;
  const g0 = o.g0 ?? -0.25, g1 = o.g1 ?? tg0 + 0.05;
  const t = Math.tan(ang * DEG);
  const gm = o.grip || o.frame, vert = /^wood|^bakelite/;
  const gTop = fb + 0.15;
  const gg = G.deform(side(gripPts(g0, g1, gTop, gL, ang, { grooves: o.grooves, beaver: true, palm: o.palmSwell ?? 0.15 }), gW, { r: 0.14, bevel: 0.3, bseg: 4, cseg: 5 }), (v) => {
    const k = Math.min(1, Math.max(0, (gTop - v.y) / gL));
    v.x *= 1 + 0.1 * Math.sin(k * Math.PI);   // palm swell
  }, 50);
  b.add(gm, gg, { uvRot: vert.test(gm) });
  if (o.panel && D) {
    // inset side panels (wood / bakelite / stipple) proud of the frame
    for (const sx of [-1, 1]) b.add(o.panel, side(gripPts(g0 + 0.3, g1 - 0.25, fb - 0.35, gL - 1.0, ang).map((p) => [p[0], p[1], 0.2]), 0.14, { x: sx * (gW / 2 + 0.02), r: 0.15, bevel: 0.05, bseg: 2 }), { uvRot: vert.test(o.panel) });
    if (o.panelScrews) for (const sx of [-1, 1]) G.screw(b, 'steel', [sx * (gW / 2 + 0.1), fb - 0.75 - gL * 0.4, -((g0 + g1) / 2 - (gL * 0.4 + 0.75) * t)], 0.08, sx > 0 ? 'x' : '-x');
  }
  if (o.wire && D) {
    // copper wire bound round the grip in two bands
    for (const [a0, a1] of [[0.5, 0.72]]) {
      const n = 9;
      for (let i = 0; i < n; i++) {
        const y = fb + 0.15 - gL * (a0 + (a1 - a0) * (i / (n - 1)));
        const mid = (g0 + g1) / 2 - (fb + 0.15 - y) * t;
        b.add(o.wire, torus(1, 0.04, { rs: 4, ts: 18 }), { p: [0, y, -mid], r: [90 - ang, 0, 0], s: [gW / 2 + 0.05, ((g1 - g0) / 2 + 0.12) / Math.cos(ang * DEG), 1] });
      }
    }
  }
  if (o.lanyard && D) b.add('steel', torus(0.22, 0.05, { rs: 5, ts: 14 }), { p: [0, fb + 0.15 - gL - 0.2, -(g0 - gL * t + 0.3)], r: [0, 90, 0] });
  // controls
  if (D) {
    b.add('steel', side([[2.6, vb - 0.12], [3.7, vb - 0.1], [3.7, vb - 0.32], [2.7, vb - 0.3]], 0.07, { x: -W / 2 - 0.02, r: 0.05 }));
    b.add('polymer', box(0.08, 0.3, 0.3, { r: 0.04 }), { p: [-gW / 2 - 0.02, fb - 0.2, -(g1 + 0.15)] });
    if (o.lever) b.add('steel', side([[0.1, vb - 0.1], [0.9, vb - 0.05], [0.95, vb - 0.3], [0.3, vb - 0.4]], 0.1, { x: -gW / 2 - 0.02, r: 0.08, bevel: 0.03 }));
  }
  if (o.hammer) {
    b.part('hammer', [0, vb + 0.2, 0.05]);
    b.add('steel', side([[-0.35, vb + 0.15], [0.1, vb + 0.15], [0.05, vb + 0.6], [-0.2, vb + 0.8], [-0.45, vb + 0.65]], 0.3, { r: 0.1, bevel: 0.04 }));
    b.part('body');
  }
  b.part('trigger', [0, fb, -(tg0 + 0.9)]);
  b.add(o.trig || 'steel', side([[tg0 + 0.7, fb + 0.05], [tg0 + 1.02, fb + 0.05], [tg0 + 0.98, fb - 0.35], [tg0 + 0.85, fb - 0.65], [tg0 + 0.68, fb - 0.68], [tg0 + 0.78, fb - 0.3]], 0.22, { r: 0.07, bevel: 0.03 }));
  b.part('body');
  // ---------------- magazine ----------------
  b.part('mag', [0, fb - gL + 0.1, -g0]);
  const mb = fb + 0.15 - gL;
  b.add('steel', side([[g0 + 0.3 + 0.9 * t, fb - 0.6], [g1 - 0.25 + 0.9 * t, fb - 0.6], [g1 - 0.25 - (gL - 0.8) * t, mb + 0.1], [g0 + 0.3 - (gL - 0.8) * t, mb + 0.1]], gW * 0.72, { r: 0.05, bevel: 0.03 }), { c: 0x999999 });
  b.add(o.magBase || 'polymer', side([[g0 + 0.05 - gL * t, mb + 0.12], [g1 + 0.02 - gL * t, mb + 0.12], [g1 + 0.02 - gL * t - 0.05, mb - (o.magExt ?? 0.18)], [g0 + 0.1 - gL * t, mb - (o.magExt ?? 0.18)]], gW + 0.02, { r: 0.08, bevel: 0.05 }));
  b.part('body');
  // ---------------- suppressor sleeve (hexagonal section, original) ----------------
  if (o.sup) {
    const s0 = L + bx - 0.1;
    b.part('silencer', [0, 0, -s0]);
    b.add(o.supMat || o.slide, lathe([[0.18, s0], [0.5, s0 + 0.08], [0.58, s0 + 0.3], [0.58, s0 + o.sup - 0.25], [0.5, s0 + o.sup], [0.16, s0 + o.sup], [0.15, s0 + o.sup - 0.1]], 6, { crease: 25, phi0: Math.PI / 6 }), { c: 0xcccccc });
    if (D) for (let i = 0; i < 3; i++) b.add(o.supMat || o.slide, box(1.2, 0.04, 0.05, { r: 0.02 }), { p: [0, 0, -(s0 + 1.2 + i * (o.sup - 2.2) / 2)], r: [0, 0, 90], c: 0x505050 });
    b.add('dark', cyl(0.14, 0.14, 0.05, 12, { u0: s0 + o.sup - 0.03 }));
    b.anchor('muzzle_s', [0, 0, -(s0 + o.sup + 0.02)]);
    b.anchor('silGrab', [0, 0, -(s0 + o.sup * 0.6)]);
    b.part('body');
    b.add('steel', cyl(0.24, 0.24, 0.5, 14, { u0: L + bx - 0.1 }), { c: 0x999999 });
  }
  b.anchor('muzzle', [0, 0, -muzzleU]);
  b.anchor('eject', [W / 2 + 0.1, vt - 0.2, -(L * 0.45)]);
  b.anchor('pivot', [0, -1.6, -(g1 * 0.8)]);
  const cfg = pistolCfg({ gripTop: [(g0 + g1) / 2 + 0.05, fb + 0.1], ang, width: gW, slideTravel: o.travel ?? L * 0.24 });
  if (o.sup) cfg.hands.silGrab = { p: [-0.85, 0.0, -(L + bx + o.sup * 0.55)], across: [0, 0.1, 1], palm: [0.95, 0.2, 0], pose: 'cup' };
  cfg.silencer = !!o.sup;
  return cfg;
}

export const SIDEARMS = {
  // Atlas Fennec: painted slab slide, fish-scale scallops, cedar grip bound with copper wire
  glock: { L: 6.85, H: 1.12, W: 0.98, style: 'slab', slide: 'gunmetal', frame: 'paint_sand', grip: 'wood_cedar', wire: 'wire', ang: 20, gripL: 4.1, gripW: 1.18, tg: 'round', cuts: 'scallops', selector: true, magBase: 'paint_rust', singleDot: true, dot: 'paint_red' },
  // Kestrel SP-1: anodised wedge slide + lightening window, stippled polymer frame
  usp: { L: 7.1, H: 1.12, W: 1.0, style: 'wedge', slide: 'anod_slate', frame: 'poly_slate', grip: 'stipple_slate', ang: 18, gripL: 4.3, gripW: 1.2, tg: 'square', lever: true, rail: true, bx: 0.55, sup: 6.9, cuts: 'slots', window: true, tritium: true, supMat: 'anod_dark' },
  // Kestrel SP-5: long low wedge, two-tone, ribbed grip insert
  fiveseven: { L: 7.9, H: 1.02, W: 0.9, style: 'wedge', slide: 'anod_dark', frame: 'poly_slate', grip: 'poly_slate', panel: 'stipple_slate', ang: 16, gripL: 4.5, gripW: 1.25, tg: 'square', rail: true, tg1: 4.3, cuts: 'slots', tritium: true },
  // Ondra P4: stepped slide, green-grey enamel, checkered oxblood bakelite panels
  p250: { L: 7.0, H: 1.15, W: 1.0, style: 'step', slide: 'paint_ondra', frame: 'paint_ondra', grip: 'paint_ondra', panel: 'bakelite_ox', panelScrews: true, ang: 18, gripL: 4.2, gripW: 1.16, tg: 'square', cuts: 'ribs', hammer: true, rib: 'paint_ondra' },
  // Ondra P6 Auto: long slide, compensator stub, select lever
  cz75: { L: 7.4, H: 1.15, W: 1.0, style: 'step', slide: 'paint_ondra', frame: 'blued', grip: 'blued', panel: 'bakelite_ox', panelScrews: true, ang: 18, gripL: 4.3, gripW: 1.16, tg: 'square', cuts: 'ribs', hammer: true, comp: 0.9, selector: true, magExt: 0.55 },
  // Ferro Ponente: rounded-top blued slides, walnut grips, lanyard ring
  dualberettas: { L: 8.0, H: 1.15, W: 0.98, style: 'round', slide: 'blued_deep', frame: 'blued_deep', grip: 'blued_deep', panel: 'wood_walnut', panelScrews: true, ang: 16, gripL: 4.3, gripW: 1.2, tg: 'round', hammer: true, lever: true, bx: 0.25, tg1: 4.4, cuts: 'ribs', lanyard: true },
  // Kestrel Arc Stunner
  zeus: { L: 5.5, H: 1.5, W: 1.3, style: 'wedge', slide: 'poly_black', frame: 'poly_slate', grip: 'stipple_slate', ang: 12, gripL: 3.4, gripW: 1.25, tg: 'round', cuts: 'none', bx: -0.2, singleDot: true, dot: 'paint_yellow' },
};

export function buildPresetSidearm(b, key) {
  const o = SIDEARMS[key] || SIDEARMS.glock;
  const cfg = buildSidearm(b, o);
  if (key === 'zeus' && b.detail) {
    // amber cartridge face with two electrode prongs + side charge LED strip
    b.add('paint_yellow', box(1.22, 1.38, 0.45, { r: 0.12 }), { p: [0, 0.37, -5.55] });
    b.add('paint_black', box(1.0, 1.1, 0.08, { r: 0.06 }), { p: [0, 0.37, -5.8] });
    for (const x of [-0.3, 0.3]) b.add('bright', cyl(0.07, 0.04, 0.25, 10, { u0: 5.8 }), { p: [x, 0.37, 0] });
    for (const s of [-1, 1]) b.add('led_red', box(0.03, 0.08, 1.6, { r: 0.02 }), { p: [s * 0.66, 0.5, -3.0] });
  }
  if (key === 'usp') cfg.silencer = true;
  return cfg;
}

// ---------------- Ferro Tramontana: heavy semi-automatic pistol ----------------
export function buildTramontana(b) {
  const cfg = buildSidearm(b, {
    L: 7.6, H: 1.38, W: 1.22, style: 'slab', slide: 'stainless', frame: 'blued_deep', grip: 'blued_deep', panel: 'wood_walnut', panelScrews: true,
    ang: 17, gripL: 4.6, gripW: 1.28, tg: 'square', cuts: 'ribs', rib: 'blued_deep', comp: 1.9, compMat: 'blued_deep', hammer: true, lever: true, tg1: 4.4, travel: 1.4, singleDot: true, dot: 'paint_red',
  });
  if (b.detail) {
    // flat facets along the slide flanks + a fluted recoil-spring housing under the comp
    for (const s of [1, -1]) b.add('stainless', box(0.03, 0.5, 4.6, { r: 0.01 }), { p: [0.62 * s, 0.55, -4.6], r: [0, 0, 14 * s], c: 0xf0f0f0 });
    b.add('blued_deep', lathe([[0.22, 7.6], [0.26, 7.7], [0.26, 9.3], [0.2, 9.45]], 12), { p: [0, -0.68, 0] });
  }
  return cfg;
}
