# Brief for every feature agent

You are one of ~11 specialist agents building **SIROCCO**: an original browser tactical
shooter in Three.js (r180, vendored), set in a sun-bleached North African hill town (map:
**Qasr**). The quality bar is a 2025–2026 AAA tactical shooter, but nothing is copied from
one: no Valve / Counter-Strike names, maps, logos, UI art, agents, skins, signage or text.
A harsh critic agent will screenshot your work. Anything that reads as "a Three.js demo"
(flat lighting, untextured boxes, grey default materials, tile repetition, jaggies, floaty
movement, pea-shooter guns, generic UI) fails.

## Naming (player-visible identity)

| Internal key (unchanged in code) | Player-visible name |
| --- | --- |
| team `T` (attackers) | **Raiders** |
| team `CT` (defenders) | **Wardens** |
| weapon `c4`, events `bomb_*` | **breach charge** ("Plant charge", "Disarm", "Disarm kit") |
| `bombsites.A` / `.B` | **Objective A** / **Objective B** |
| map module `src/map/dust2.js` | map **Qasr** |
| weapon keys (`ak47`, `awp`, ...) | fictional models from `src/weapons/registry.js` `name` |

Round results read "Raiders win", "Wardens win", "Charge detonated", "Charge disarmed",
"Wardens hold the town". Every UI string comes from `src/game/identity.js` (teams, reasons,
area names) or the registry (weapon names); never hard-code a CS / Dust II term in UI text.
Weapon makers: **Kestrel** (Warden issue, `Kestrel AR-7`), **Atlas** (Raider workshop,
animal names: `Atlas Oryx`), **Ferro** (Mediterranean winds: `Ferro Levante`), **Ondra**
(precision steel, letter+number: `Ondra R12`).

## Before you write code

1. Read `CONTRACT.md` in full. It defines units, axes (Source coordinates map 1:1),
   the `World` service locator, and every cross-module interface.
2. Read `src/main.js` to see how your module is loaded and called.
3. Read the current version of the files you own (they are baseline stubs you replace).

## Hard rules

* **Only edit files you own** (listed in your task). You may read anything. You may create
  new files inside your own directory and `tools/<yourname>*` for lab pages/tests.
* **Do NOT run `git commit`, `git add`, `git stash`, `git checkout` or anything that
  touches the index or working tree state.** Several agents share this checkout. The lead
  commits.
* **No external assets or network at runtime.** Everything (textures, meshes, sounds) is
  generated procedurally in code. Do not copy Valve textures, logos, sounds, layouts or
  names; SIROCCO is an original game.
* Code against the contract. If the thing you depend on is still a stub, your code must
  still run against the stub (feature-detect with `?.`).
* Never throw at module load time. A broken import takes other agents' screenshots down.
* No per-frame allocation in hot paths. Reuse scratch vectors. Keep draw calls sane
  (merge static geometry, use InstancedMesh for repeated props).
* Match the existing code style: ES modules, 2-space indent, short purposeful comments.

## Verifying your work (mandatory)

```bash
cd /home/user/dust2
node tools/shot.mjs --list-poses
node tools/shot.mjs --pose <name> --out /tmp/<you>/x.png --w 960 --h 540      # iterate small
node tools/shot.mjs --poses a,b,c --outdir /tmp/<you>/round3 --w 1600 --h 900  # final check
node tools/shot.mjs --pose <name> --probe                                      # perf JSON
node tools/shot.mjs --pose <name> --eval "cv.exposure=1.2" --out /tmp/<you>/y.png
node tools/shot.mjs --query "lab=textures" ...    # extra URL params for your own lab modes
node --import ./tools/three-resolve.mjs your_test.mjs                          # node tests
```

Then **look at the PNG with the Read tool**. The harness is software-rendered (SwiftShader)
so it is slow — iterate at 960×540 — and it exits non-zero on *any* console error, page
error or boot failure; treat that as a failing build. Only two browsers run at once
(semaphore), so if you see "waiting for a free render slot" just wait.

If you need a scene that isn't reachable from a pose (a texture swatch board, a weapon
turntable, a character T-pose), build a small lab page at `tools/<yourname>lab.html`
that imports your module, and screenshot it with Playwright yourself (copy the pattern in
`tools/shot.mjs`; it uses `/opt/node22/lib/node_modules/playwright`).

## Your self-critique loop

After each meaningful change: screenshot, look, and answer honestly — *"If I put this next
to a frame from a current AAA tactical shooter, what is the first thing that gives it away?"* Fix that
exact thing. Repeat. Stop only when you run out of things a harsh reviewer would name, or
you hit a genuine technical limit (say which).

## Your final report (≤ 350 words, returned as your final message)

* What you built, file by file (one line each).
* Paths of your best 2–4 screenshots.
* Perf numbers from `--probe` if relevant.
* **Honest** list of remaining weaknesses, ranked.
* Contract change requests (don't edit CONTRACT.md yourself).
