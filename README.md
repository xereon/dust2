# SIROCCO

An original browser tactical shooter, built in Three.js. Two squads fight through **Qasr**, a
sun-bleached North African hill town at late morning: the **Raiders** carry a breach charge to
Objective A or B, and the **Wardens** hold the town.

Open `index.html` over HTTP (GitHub Pages works as-is; locally: `npx serve .`). No build step:
pure ES modules, Three.js r180 vendored under `vendor/`, and every texture, mesh and sound is
generated procedurally at runtime, so no game assets are shipped.

* `CONTRACT.md`: module interfaces, units (Source units, Source angle convention), events and
  the internal-key to player-name mapping (`T` = Raiders, `CT` = Wardens, `c4` = breach charge).
* `AGENTS.md`: how to run the headless screenshot/probe harness in `tools/`.
* `src/game/identity.js`: every player-visible team, objective and area name.
* Controls: WASD move, mouse aim/fire, Space jump, Ctrl crouch, Shift walk, R reload,
  B armory (buy menu), Tab scoreboard, 1–5 / Q weapon slots, G drop, E use / plant / disarm.
