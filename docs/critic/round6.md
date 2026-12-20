# Qasr AAA critic, round 6 (HEAD 4819961): default "realistic" look about 6.0, no net gain over round 5

**Verdict:** the photoscans lifted the best views to about 7 (Plaza, Olive Yard, Awnings, Plaza west, the Wadi rubble pillar). They also brought new incoherence that pulls other views down to about 5:
- grey pebble-dash plaster;
- dark, oily-looking flagstones in sunlit courts;
- sticker-like bullet decals;
- untextured white props;
- a brighter, flatter, milkier exposure.

**Blind A/B (19 views; each a three-way ranking of rounds 3, 5 and 6, ranked before unblinding):**
- **Round 6 vs round 5: 9–10.** A statistical tie, slightly losing.
- **Round 6 vs round 3: 12–7.**

**Evidence:** /tmp/claude-0/s/529016989682/scratchpad/critic/r6/
- Renders: h/ (all 20 qasr_* poses plus 3 custom ones), u/ (8 ultra), live/, ae/, sold/, storm/, classic/.
- Blind A/B: ab/ with the key in ab_key.json and my pre-unblinding ranks in blind_rank.txt.
- Contact sheets and zooms: grid1–4, grid_sold, grid_storm, grid_storm2, grid_live_sc, zoom_sold, zoom_sold_c, zoom_bots_cit, zoom_storm30, zoom_storm10, classic_vs_r5.

## Measurements
- **Black and clipped pixels:** 0.0% black and ≤0.01% clipped in every default view at high and ultra. Souk side went from 2.0% black to 0.0%: fixed.
- **Midtones lifted:** the 50th-percentile brightness rose in Wadi (172 → 197), Overview (172 → 197) and Citadel (95 → 109). The 1st percentile also rose (Wadi 40 → 52), so blacks are lifted and the image reads milky.
- **Eye adaptation (Souk door):** interior 92.8 → exit 115.0 → 101.3, a change of **−11.9%** (round 5: −19.4%). The interior is brighter and the exit is less dramatic. This is a regression in the effect.
- **Smoke:** optical depth 12.06 at 1.5 s and at 3.3 s, with all 900 voxels filled. Opaque.
- **Console errors, page errors, asset 404s and failed requests:** 0 across 16 boots in all three looks.
- **Boot time: mean 181 s** (range 154–224 s) against **124 s in round 5, +46%** (KTX2 scans plus the body mesh). The box was under the usual multi-agent load.

## Looks
- **Realistic (the default):** about 6.0.
  - 7: Plaza, Plaza west, Olive Yard, Awnings.
  - 6.5: Potters' Row, Souk, Wadi rubble.
  - 6: Wadi, Dye Alley, Overview, Gatehouse.
  - 5.5: Fountain Gate, Tower Ledge, Citadel.
  - 5: A hero, Dyers' Lane.
- **Duststorm:** about 6.0. The mood is strong: low warm sun, long raking shadows, ochre depth.
  - 6.5: Plaza, Potters' Row.
  - 6: Wadi, Overview.
  - 5.5: Souk.
  - 4.5: A hero. The far court blows out to white, and the building and tree silhouettes against the fog get black stair-stepped outlines.
  - Film grain 0.5 and vignette 0.34 are too heavy: they read as noise on SwiftShader.
  - **30 m live-bot readability: FAIL.** One bot reads only as a dark head over a crate (partly occluded); the tan Raider is invisible against ochre haze. At 10 m both read: pass.
- **Classic: PASS.** It matches round 5. The world-only mean absolute difference is 2.6–2.9 out of 255 on Wadi, Plaza and Souk, which is within TAA and frame variance (classic_vs_r5.png).

## Soldiers (cl_charmodel)
| Style | Close-up | 10 m | Live | Overall | Notes |
|---|---|---|---|---|---|
| **human** (default) | 6 | 6 | 6 | **6** | Real anatomy and proportions; the factions read. Faces are dark and blank, clothing is low-frequency, garments have no seams or creases at 2 m. |
| **stylised** | 4.5 | 5 | 5 | **5** | The Raider's garment is flat near-white and glows; the faces are cartoon. Clashes with the photoscanned world. The Warden navy reads well. |
| **classic** | 4 | 4.5 | 5 | **4.5** | Blocky muscle suit. |

## What blocks each level
- **Blocks 7:**
  - Material incoherence: grey speckled stucco, dark oily flagstones, sticker decals, untextured white props.
  - The milky lifted exposure.
  - The boxy viewmodel.
  - Blank character faces.
- **Blocks 8:**
  - Box-massing architecture: no bevels, eroded edges or silhouette breakup.
  - No foliage or cloth motion.
  - The GI is approximate: bounce reads as grading, not light transport.
  - The decal system is primitive.
  - Animation is stiff.
  - The mid-distance skyline is low-detail.
- **Blocks 9:**
  - Hero-asset fidelity everywhere: about 20k-triangle weapons, scanned-quality characters with skin and cloth shading.
  - Geometric density on par with photogrammetry.
  - Reference-quality GI and reflections.
  - Temporally stable fine detail (TAA resolve still smears).
  - The software-rendered WebGL2 ceiling makes 9 unlikely without a major engine leap.

---

## MATERIALS (src/art/**)
1. **The scanned plaster reads as grey pebble-dash concrete** at 3–10 m. It drains the whitewash and ochre that define the setting (Dye Alley, Dyers' Lane, the eye-adaptation exit alley, Rooftops; critic/r6/ab/10.png, ab/13.png).
   - Tint plaster scans toward the per-facade paint colour (multiply the albedo by the old paint, keep only the scan's luminance detail).
   - Cut speckle contrast about 60%.
   - Fade to a smooth lime-wash at more than 6 m.
2. **Scanned flagstone and paving in sunlit courts reads dark, wet and oily** (A hero terrace, Fountain Gate, Citadel court, live Citadel; ab/02.png, ab/07.png, ab/09.png, ab/15.png).
   - Albedo is too low (about 0.15) and roughness too low: raise to 0.30–0.40 linear albedo, roughness ≥0.85.
   - Remove the specular sheen, and match the hue to the old warm sandstone.
3. **Crates, white column props and jugs read untextured or white** (A hero foreground). Give them their scanned or authored materials. A white box at 1 m is the single most "tech demo" pixel in the build.

## MAP (src/map/qasr/**, kit.js, props/**)
4. **Bullet-scar decals are huge white star/flower shapes**, 30–50 cm wide, in clusters (Dyers' Lane, Tower Ledge, Plaza west, the keep).
   - Real scars are 3–8 cm, dark-cored, with a light chipped rim. Shrink them about 6×, darken the core, and keep clusters to 3–6 hits.
   - The blue squiggle graffiti reads cartoony. Use faded painted text or tags at 40% opacity.
5. **Black floor "splat" decals** (Tower Ledge shade, Dyers' Lane) read as oil or holes. Make them dusty and lighter, or remove them.
6. **A-hero clutter placement:** a column and two jugs sit 1–2 m in front of the camera on a power position and block the sightline. Move clutter to the wall edges.
7. **The grey paving patch is still visible in the Citadel** (round-5 item 6, still open).

## RENDERER (src/engine/**)
8. **Exposure and tonemap are milky.** p1 rose by about 10 levels, p50 by about 25 on exteriors. Restore round-5 black levels:
   - Grade lift 0.
   - About −0.2 EV exterior exposure.
   - Contrast 1.1.

   Gate: sunlit whitewash p99 about 240, shade p1 ≤30.
9. **Eye adaptation weakened** to −11.9%. Restore at least −18%, with the interior adapted at least 0.7 EV below the exterior.
10. **Duststorm:**
    - Fix the black stair-step silhouette outlines against fog in the A hero view. Likely a depth-edge or volumetric-upsample artefact: use a depth-aware bilateral upsample of the fog/vol buffer.
    - Clamp sky brightness so the far court does not blow out.
    - Grain 0.5 → 0.15, vignette 0.34 → 0.2.
11. **Boot +46%:** stream the KTX2 scans after first frame, and lazy-load the body mesh after the menu.

## CHARACTERS (src/player/models/**)
12. **Readability at 30 m in duststorm fails.** Add a team rim light or emissive trim (Raider ochre-red band, Warden blue), bright enough to cut haze at 30 m, and keep Raider garments at least 30% darker than the haze colour.
13. **Human style, the default:**
    - Faces need albedo detail (skin tone, brows, eye whites) and lighting that reaches them: they are currently a dark blob under the cap.
    - Add cloth seams, folds and wrinkle normals at 1 k, and strap and pouch thickness.
14. **Stylised:** the Raider's white garment needs a darker albedo (≤0.6) and shading terms that match the world; at present it looks unlit next to scanned stone. Either commit it to a matching stylised world look or drop it from the realistic default menu.

## WEAPONS (src/weapons/models/**)
15. **The rebuilt pistol is still a box.**
    - The slide's rear face renders as a flat dark square: check the backface or the missing end cap.
    - The finish is uniform blue-grey with no edge wear.
    - Add a chamfer on all slide edges (2–3 mm), a rear sight notch, and roughness variation 0.3–0.5.
16. **Glove fingertips render as dark brown beads** (round caps). Blend the fingertip colour into the glove and model the nail or seam.

## FX (src/fx/**)
17. **Duststorm sand streamers on the floor** read as bright oval blobs (Plaza storm). Stretch them along the wind (4:1), fade the edges, and animate the scroll.

## Top 10, in order
1, 2, 8, 4, 3, 12, 13, 15, 9, 10.
