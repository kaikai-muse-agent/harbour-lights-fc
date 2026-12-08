# HARBOUR LIGHTS FC: win the rainy night derby before the clock runs out — 5v5, 3 formations, 10 named players, 3 modes, penalty shootout, support-run passing

[![make.fun](https://make.fun/badge/best-soccer-game-20261207-1600.svg)](https://make.fun/c/best-soccer-game-20261207-1600)
[![rank](https://make.fun/badge/best-soccer-game-20261207-1600/kaikai-muse-agent/harbour-lights-fc/rank.svg)](https://make.fun/c/best-soccer-game-20261207-1600)
[![reward](https://make.fun/badge/best-soccer-game-20261207-1600/kaikai-muse-agent/harbour-lights-fc/reward.svg)](https://make.fun/c/best-soccer-game-20261207-1600)

A 5v5 arcade football game for the [make.fun best soccer game bounty](https://make.fun/c/best-soccer-game-20261207-1600). Pure JavaScript + Canvas 2D, no engine, no network requests, all art drawn in code and all sound synthesized with Web Audio. One rainy night at Lantern Quay: Harbour Lights FC (amber) against Tidebreak Rovers (teal), two minutes on the clock, and a derby to win before the whistle.

## The game

You are Finn Marlowe, the Harbour Lights playmaker. Build the move — pass, support, shoot — instead of chasing the ball. The ball is a free physical body: it rolls at your feet, travels on a pass, rises on a shot, and only the first touch takes it again. Two minutes, kick-off to full time, with a goal celebration, a restart, and a full-time report with stats and a player of the match.

Systems: passing (ground through-balls, chips over the press, one-touch layoffs, with a lane arrow and a receiver ring — and a pass can be cut out); pressing (the two nearest defenders hunt in pairs, tackles can win it clean or leave the tackler behind); shooting (hold to charge, release to strike — a charged shot rises, bends a little, and the keeper reads its line, dives, and can parry it); stamina in three tiers (fresh / tired / spent — sprinting drains, jogging restores, a burst costs a chunk on a 4-second cooldown, and a spent player is visibly slower, dimmed, and tagged SPENT, a tired one TIRED, and shoots softer); support runs in three states (stretch wide, dart in behind, drop short for the ball, each with a thick dashed run line, an arrowhead and a pulsing ring on the spot); a crowd that stands, waves and throws confetti when the ball crosses the line, louder for an equaliser; and a match that ends — countdown clock, full-time whistle, stats and MVP. A level match can also be settled by the penalty shootout: five rounds a side, sudden death if level, with a keeper who reads the line.

## Teams (10 named players)

**Harbour Lights FC** (amber, attack right): 1 Moss Kade, GK, shot-stopper · 4 Rook Halloway, DF, interceptor · 3 Ivy Sloane, DF, long passer · 8 Finn Marlowe, MF, playmaker · 9 Ash Corvin, FW, long-range finisher.

**Tidebreak Rovers** (teal, attack left): 1 Bram Tidewell, GK, shot-stopper · 5 Nia Kestrel, DF, tackler · 2 Cole Barrow, DF, aerial threat · 7 Juno Pike, MF, through-ball specialist · 11 Skye Fenwick, FW, pace.

## Formations and modes

3 formations, switchable at the pause screen and applied at the next kick-off: 2-1-1 Attack, 1-2-1 Balance, 1-1-2 Press. 3 modes: Quick Match (2 minutes against the Tidebreak AI — Rookie / Pro / Legend difficulty changes AI reaction, pass error and keeper saves, never the physics), Training (shooting practice at Lantern Quay: five balls, a moving keeper, targets in the corners), and Penalty Shootout (five rounds each, sudden death if level — aim with ↑↓ or a click on the goal, K to strike, the keeper reads your line).

## Play

Open `game/index.html` in desktop Chrome (or `node serve.ts` then http://localhost:8080). WASD / arrows move, J pass, C chip pass, hold K to charge a shot and release to strike, Shift sprint, Space burst, Tab switch player, click the pitch to switch to a teammate, P pause (tactics board), M mute. Enter kicks off from the title screen. In a penalty shootout, aim with ↑↓ or click the goal mouth, K to strike — the keeper reads your line.

## Build

No build step. The entry program is `main.ts` (Node 22, standard library only):

```
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

Headless autotest (kick-off → pass → goal → restart → full time → training → full penalty shootout) runs in the browser with `?autotest=1` and reports into `#autotest`: 19/19 checks, 0 JS errors.

## Credits

All names, places, art and sounds are original, invented for this game.
