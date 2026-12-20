# Qasr AAA critic, round 5 (HEAD 7b578af): about 6.0–6.5 overall, a new best

**Blind A/B (19 views, each a three-way ranking of rounds 3, 4 and 5 judged before unblinding):**
- **Round 5 vs round 4: 16–3.** Round 4 kept only the smoke (marginal) and the adapted Souk interior (marginal).
- **Round 5 vs round 3: 13–6.** Round 3 is still preferred at Potters' Row, the Souk at high, Fountain Gate, Tower Ledge, the Citadel and Awnings.

The round-4 regression is undone. The gentle AT_MID now reads as dressed masonry rather than foil.

**Evidence:** /tmp/claude-0/s/529016989682/scratchpad/critic/r5/
- h/: all 20 qasr_* poses plus 3 custom poses, at high.
- u/: 8 views at ultra.
- live/, ae/: the live bot views, the smoke and the eye-adaptation triple.
- ab/: the three-way ranking images, keyed in ab_key.json, with my pre-unblinding ranks in blind_rank.txt.
- grid1.png, grid2.png, mask_souk_side.png, zoom_combo.png.

## Measurements
- **Clipping:** ≤0.06% in every view. Solved.
- **Black pixels:** ≤0.6% everywhere, except Souk side at 2.0% (new): the awning-gap ceiling and its underside render pure black (mask_souk_side.png).
  - Dyers' Lane fell from 2.9% to 0.6%: the barred glass now glows.
- **Eye adaptation (Souk door):** interior 88.4 → exit 123.9 → 99.9 after 2.5 s, a change of −19.4% (round 4: −19.0%; round 3: −20.6%). Steady.
- **Smoke:** optical depth 12.20 at 1.5 s and at 3.3 s, with all 900 voxels filled. Opaque, no facade veil.

## Status of the round-4 items
| # | Item | Status |
|---|---|---|
| 1 | AT_MID overcook | FIXED: walls flat at range, no foil glint on the keep, no sand caustics |
| 2 | Hero windows | PARTIAL: the Dyers' window is back. The Potters' left barred window and the Awnings' barred window/AC are back at high but still missing in some ultra frames (see map item 2). |
| 3 | Black barred glass | FIXED (warm glow) |
| 4 | SSIL bleed | MOSTLY FIXED: a faint warm halo remains around the citadel red banner |
| 5 | Alley-end shaft | FIXED: a canyon sun haze is visible at the end of the eye-adaptation alley |
| 6 | Hills | FIXED: terraces, groves and hamlets read |
| 7 | Characters | PARTIAL |
| 8 | Viewmodel | PARTIAL |
| 9 | PCF | FIXED |
| 10 | Banners / mid steps | FIXED |

## Scores at high (0–10; 3 = tech demo, 5 = good indie, 7 = solid AA, 9 = AAA would ship it)
- **6.5:** Wadi, Plaza, Plaza west, A roof, Dye Alley, Olive Yard.
- **6:** Potters' Row, A hero, Fountain Gate, Tower Ledge, Souk, Souk side, Awnings, Citadel, Gatehouse, Dyers' Lane, Overview, hills.
- **5.5:** citadel keep, mid steps, Souk floor, Rooftops.
- **5:** the top-down view.
- **Live bots:** 5.5 / 5.5.
- **Smoke:** 7.
- **Eye adaptation:** 6.5.

**Why it is not yet 7:**
- **Materials:** still soft, procedural and low-frequency at 1–3 m.
- **Characters:** read as low-poly mannequins.
- **Viewmodel:** reads as a toy.
- **Shade:** flat, with no bounce-colour gradation.
- **Small missing things:** no foliage motion or sway, no wind cloth, no decals (bullet scars, posters, graffiti stains), and almost no ground clutter beyond crates.

---

## RENDERER (src/engine/**)
1. **Souk-side awning gap renders pure black** (2.0% of the frame; mask_souk_side.png). Either the ceiling or roof underside behind the striped awning has no GI or sky light, or a world-pass shader is missing its rpGBuf output. Check the awning-cloth material, which may be the custom shader, and the roof underside's probe validity: shaded interiors should floor at 0.02–0.04 luminance.
2. **Shade is flat:** shaded walls are one uniform beige-grey (Plaza west, Wadi). Add:
   - A vertical bounce gradient: about +20% warmth in the bottom 1.5 m of walls facing sunlit ground.
   - Sky-blue fill at the top, around 0.03 of the sky luminance.
   - SSIL sample radius 0.5–2 m with bent-normal AO, so wall–floor corners get colour, not only darkening.
3. **Residual SSIL warm halo** around the citadel red banner (zoom_combo.png, bottom right). Reject SSIL samples whose depth differs from the receiver by more than 0.3 m; flat banners against walls should not bleed.
4. **Souk at high is softer and hazier than in round 3** (round 3 won that pair). The canyon haze also reaches interiors. Gate the sun haze by sky visibility below 0.3, so it stays out under roofs.

## MAP (src/map/qasr/**, kit.js, props/**)
5. **Ground-level storytelling is thin.** Decals and clutter: (with item 15)
   - Bullet scars, chipped plaster and torn poster decals on 20–30% of the street-facing walls at head height.
   - Rubbish and fruit crates and woven baskets at stall bases.
   - Cables sagging between facades.
   - Laundry on 2–3 more lines.
   - Potted plants on balconies.
   - Sand in every inside corner, not only at hero spots.
   - Target: at least 6 distinct props within 10 m of every gameplay pose.
6. **The grey paving-variant patch is still visible** in the citadel and live-citadel views (a light grey hard-edged quad near the right gate). Paint it through the floor mask like the Olive Yard fix.
7. **The top-down view still shows the old grid of identical white blocks** around the town. Give skyline blocks 3–4 height tiers, roof clutter (tanks, dishes, parapets), occasional courtyards, and colour variance of ±10%.
8. **Rooftops:** the background facades still have identical slot windows on a regular grid. Use the frozen varied window set there too.

## MATERIALS (src/art/**)
9. **Close-range detail at 1–3 m is still soft and procedural.**
   - Raise hero plaster/stone texel density to at least 512 px/m at ultra, or use a tiling 0.5 m detail albedo/normal at 0.25 strength that fades by 3 m.
   - Add edge wear on corners: a curvature-driven lighter albedo, +0.1 roughness.
   - Add water and dust streaks below sills and pipes.
10. **Wood (crates, stalls, doors):** visible stripe banding and no grain normal. Add a grain normal and give planks an albedo variation of ±10% each.

## CHARACTERS (src/player/models/**)
11. **Mannequin read:** silhouettes are blocky, the limb cross-sections are visibly hexagonal, and the faces are blank. Fixes:
    - At least 12 radial segments on limbs.
    - Separate meshes for the head wrap and cap.
    - Facial planes: brow, nose, cheek; eye-socket AO.
    - Gear: pouches, holster, sling straps, all with real thickness.
12. **Running pose:** the agents run with rigid torsos and the arms locked on the weapon. Add torso twist of ±8°, a head bob, and lower-arm counter-swing on the off hand.

## WEAPONS / VIEWMODEL (src/weapons/models/**)
13. **The pistol reads as a toy:**
    - Flat two-tone slab.
    - The "serrations" are a white logo-like decal.
    - No ejection port, no visible barrel crown, no sights.

    Fixes: model the ejection port, front and rear sights, and barrel; use real metal with roughness 0.25–0.4, metalness 1, and edge wear; turn the serrations into angled grooves in the normal map.
14. **The cuff is still a ring with a white seam line,** and the glove fingers are still tubes. Add a knuckle bump row, a gauntlet flare, and a stitched seam normal in place of the drawn white line.

## FX (src/fx/**)
15. **No impact and wear decals** in the default world (pairs with item 5): pre-placed scorch marks and bullet scars from the decal atlas, about 40 across the map.
16. **Smoke:** good (7). For a later pass:
    - Edge erosion with animated noise.
    - Wind drift of 10–20 u/s.
    - A slightly warmer lit side.

## Top 10, in order
Items 1, 2, 9, 11, 13, 5, 3, 6, 4, 12.
