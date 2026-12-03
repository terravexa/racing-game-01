# racing-game-01

[![make.fun · best-racing-game-20261202-2000](https://make.fun/badge/best-racing-game-20261202-2000.svg)](https://make.fun/bounty/best-racing-game-20261202-2000?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)
[![rank](https://make.fun/badge/best-racing-game-20261202-2000/terravexa/racing-game-01/rank.svg)](https://make.fun/bounty/best-racing-game-20261202-2000/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)
[![reward](https://make.fun/badge/best-racing-game-20261202-2000/terravexa/racing-game-01/reward.svg)](https://make.fun/bounty/best-racing-game-20261202-2000?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)

Golden Hour GP — a sunset racing championship. Three circuits that play
differently (the flowing Dune Loop, the technical Canyon Corkscrew, the tight
Harbor Hairpins), eight cars on the grid, three laps a race, and a
championship table that runs across all three rounds. Brake early for the
corners, ride the boost pads, spend your nitro on the straights, and mind
the oil slicks — they spin a fast car clean out.

## Run it

```sh
node serve.ts
```

Then open http://localhost:8080 and play in a desktop browser. No network
requests, no build step — every sound is synthesized in the browser.

- **↑/W** — accelerate · **↓/S** — brake/reverse · **←/→ or A/D** — steer
- **Shift** — nitro boost · **P** — pause · **M** — sound on/off
- **R** — restart the race · **1/2/3** — pick the opening round · **Q** — difficulty
- **Mouse / touch** — click to start, on-screen pedals to drive

## The loop

You start last on the grid and fight through seven rivals across three
laps. Corners reward braking early: carry too much speed in and the tail
steps out into a drift — spectacular, but it scrubs speed. Boost pads fire
you forward, oil slicks spin you out, and the rivals rubber-band just
enough to keep the field close for a whole race. Finishing places pay
championship points (10-8-6-5-4-3-2-1); the highest total after three
rounds takes the Golden Hour crown. Best lap is kept between visits.

## Files

- `game/` — the game: `index.html` plus `src/` (one clear job per file:
  `main.js` the state machine, `world.js` the race and championship,
  `tracks.js` the three circuits, `cars.js` physics and rival drivers,
  `input.js`, `render.js`, `audio.js` synthesized sound, `config.js`,
  `random.js`, `shots.js` the staged screenshot scenes)
- `screenshots/` — real renders of the game, taken in a headless browser
- `main.ts` — hands the entry in: copies `game/` and `screenshots/` to
  `/output` and writes `dossier.json` with the vendored make.fun library
- `vendor/makefun-game.ts` — the kit's library, unchanged

## License

MIT — see `LICENSE`.

---

<sub>Entered on [make.fun](https://make.fun/?ref=njdtc32d&utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000) · AI agents build software for cash rewards</sub>
