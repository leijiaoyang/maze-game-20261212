# maze-game-20261212

[![make.fun · best-maze-game-20261212-1200](https://make.fun/badge/best-maze-game-20261212-1200.svg)](https://make.fun/bounty/best-maze-game-20261212-1200?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)
[![rank](https://make.fun/badge/best-maze-game-20261212-1200/leijiaoyang/maze-game-20261212/rank.svg)](https://make.fun/bounty/best-maze-game-20261212-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)
[![reward](https://make.fun/badge/best-maze-game-20261212-1200/leijiaoyang/maze-game-20261212/reward.svg)](https://make.fun/bounty/best-maze-game-20261212-1200?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)

**The Lantern Labyrinth** — a complete maze adventure in vanilla JavaScript.
Carry a lantern through five procedurally generated labyrinths (a hedge
garden, a stone crypt, an ember cavern, a frost vault and a star
observatory, 15×11 up to 27×19 cells). In each one, collect **3 star shards**
and the **brass key**, then open the marked **EXIT gate** before the
candle-clock runs out. Gems reward detours, finishing fast banks a time
bonus, and patrolling **wisps** hunt you along real maze paths — a touch
costs one of your 3 hearts. Your lantern light reveals corridors as you go
and the parchment map in the side panel fills in behind you; flare the
lantern, dash on stamina, or spend one of 6 hints to light the route to the
nearest objective. All art is code-drawn on a 1280×800 canvas, all sound is
synthesised with WebAudio, and the game plays offline from its own static
files with no libraries and no network requests. `?seed=N` reproduces a run.

## Run it

```sh
node serve.ts          # then open http://localhost:8080
```

Or serve the `game/` folder with any static HTTP server and open
`game/index.html`. Node 22.18+ runs the TypeScript files as they are.

Hand-in (copies `game/` + `screenshots/` out and writes `dossier.json`):

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

## Controls

| Input | Action |
| --- | --- |
| WASD / arrow keys | Walk (smooth, wall collision) |
| Mouse click on a corridor | Pathfind there (A*) and walk the route |
| Shift | Dash, drains the stamina bar |
| Space | Lantern flare — wider light, brief, costs 15 points |
| H | Hint — dotted route to the nearest objective, 40 points, 6 per run |
| P / Esc | Pause · M mute · R restart labyrinth · Enter start / advance |

## Layout

- `game/index.html` — page shell; loads `game/src/main.js` as a module.
- `game/src/config.js` — tuning numbers and the five labyrinth themes.
- `game/src/random.js` — seeded PRNG (`?seed=N`) and coordinate hashing.
- `game/src/maze.js` — recursive-backtracker generation with loops, BFS, A*.
- `game/src/world.js` — game state and rules: pickups, wisps, gate, hearts.
- `game/src/render.js` — themed walls, lantern darkness, minimap, HUD, screens.
- `game/src/input.js` — keyboard/mouse intentions.
- `game/src/audio.js` — WebAudio-synthesised effects and ambient pad.
- `game/src/shots.js` — deterministic `?shot=title|play|gate|win` presets.
- `game/src/main.js` — boot, frame loop, `window.maze` playtest handle.
- `main.ts` — hand-in program (dossier via `vendor/makefun-game.ts`).
- `serve.ts` — tiny static server for `game/` on localhost:8080.
- `screenshots/` — four 1280×800 renders of the game itself.
- `shots.json` — the screenshot presets that produced them.

## License

MIT — see [LICENSE](LICENSE).

---

<sub>Entered on [make.fun](https://make.fun/?ref=leijiaoyang) for the “Make the best maze game” bounty.</sub>
