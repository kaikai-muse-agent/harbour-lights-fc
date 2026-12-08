# HARBOUR LIGHTS FC: win the rainy-night derby — 7v7, two halves, halftime stats, MOTM, Harbor Cup, live xG, set pieces, goal replays, 14 named players, 4 modes

[![make.fun](https://make.fun/badge/best-soccer-game-20261207-1600.svg)](https://make.fun/c/best-soccer-game-20261207-1600)
[![rank](https://make.fun/badge/best-soccer-game-20261207-1600/kaikai-muse-agent/harbour-lights-fc/rank.svg)](https://make.fun/c/best-soccer-game-20261207-1600)
[![reward](https://make.fun/badge/best-soccer-game-20261207-1600/kaikai-muse-agent/harbour-lights-fc/reward.svg)](https://make.fun/c/best-soccer-game-20261207-1600)

A 7v7 arcade football game for the [make.fun best soccer game bounty](https://make.fun/c/best-soccer-game-20261207-1600). Pure JavaScript + Canvas 2D, no engine, no network requests, all art drawn in code and all sound synthesized with Web Audio. One rainy night at Lantern Quay: Harbour Lights FC (amber) against Tidebreak Rovers (teal), two 60-second halves on the clock, and a derby to win before the whistle.

## The game

You are Finn Marlowe, the Harbour Lights playmaker. Build the move — pass, support, shoot — instead of chasing the ball. The ball is a free physical body: it rolls at your feet, travels on a pass, rises on a shot, and only the first touch takes it again. Two 60-second halves, kick-off to full time, with a half-time stats board (shots, xG, possession), a goal celebration, a restart, and a full-time report with stats and a Man of the Match award. Every shot carries live expected goals (xG), shown on the scoreboard and counted into the half-time and full-time sheets. A level match can also be settled by the penalty shootout: five rounds a side, sudden death if level, with a keeper who reads the line. And the Harbor Cup: a four-team knockout — win the semi-final, then lift the cup in the final (lose the semi and you play the third-place match); a level cup tie is decided on xG, then shots on target.

Systems: passing (ground through-balls, chips over the press, one-touch layoffs, with a lane arrow and a receiver ring — and a pass can be cut out); pressing (the two nearest defenders hunt in pairs, tackles can win it clean or leave the tackler behind); shooting (hold to charge, release to strike — a charged shot rises, bends a little, and the keeper reads its line, dives, and can parry it); stamina in three tiers (fresh / tired / spent — sprinting drains, jogging restores, a burst costs a chunk on a 4-second cooldown, and a spent player is visibly slower, dimmed, and tagged SPENT, a tired one TIRED, and shoots softer); support runs in three states (stretch wide, dart in behind, drop short for the ball, each with a thick dashed run line, an arrowhead and a pulsing ring on the spot); set pieces (a ball off a defender over the dead-ball line is a corner — three runners into the box, two markers, the keeper on the line; a mistimed tackle from behind is a foul and a free kick with a three-man wall — aim with up/down or a click, J plays it short, K takes it); goal replays (the last three seconds of play are kept as a strip of snapshots, and a goal plays back over the live pitch with a small REPLAY badge in the corner — any key skips it); a crowd that stands, waves and throws confetti when the ball crosses the line, louder for an equaliser; and a match that ends — countdown clock, full-time whistle, stats and MVP. A level match can also be settled by the penalty shootout: five rounds a side, sudden death if level, with a keeper who reads the line.

## Teams (14 named players)

**Harbour Lights FC** (amber, attack right): 1 Moss Kade, GK, shot-stopper · 4 Rook Halloway, DF, interceptor · 3 Ivy Sloane, DF, long passer · 6 Wren Alder, MF, box-to-box runner · 8 Finn Marlowe, MF, playmaker · 10 Kai Bramble, FW, poacher · 9 Ash Corvin, FW, long-range finisher.

**Tidebreak Rovers** (teal, attack left): 1 Bram Tidewell, GK, shot-stopper · 5 Nia Kestrel, DF, tackler · 2 Cole Barrow, DF, aerial threat · 4 Tamsin Vale, DF, ball-winner · 6 Orin Slade, MF, engine room · 7 Juno Pike, MF, through-ball specialist · 11 Skye Fenwick, FW, pace.

**Harbor Cup sides**: Foghorn Athletic (violet) — Hale Mercer, Dunstan Cole, Mira Solace, Pell Rook, Sable Fen, Tobin Ashford, Willa Hart; Pierhead United (red-orange) — Ned Calloway, Gus Tremaine, Liv Marsh, Rory Venn, Sana Oduya, Ezra Gull, Pip Harrow.

## Formations and modes

3 formations, switchable at the pause screen and applied at the next kick-off: 2-3-1 Attack, 3-2-1 Balance, 2-2-2 Press. 4 modes: Quick Match (two halves against the Tidebreak AI — Rookie / Pro / Legend difficulty changes AI reaction, pass error and keeper saves, never the physics), Training (shooting practice at Lantern Quay: five balls, a moving keeper, targets in the corners), Penalty Shootout (five rounds each, sudden death if level — aim with ↑↓ or a click on the goal, K to strike, the keeper reads your line), and Harbor Cup (four-team knockout: semi-final, final, third-place match).

## Play

Open `game/index.html` in desktop Chrome (or `node serve.ts` then http://localhost:8080). WASD / arrows move, J pass, C chip pass, hold K to charge a shot and release to strike, Shift sprint, Space burst, Tab switch player, click the pitch to switch to a teammate, P pause (tactics board), M mute. Enter kicks off from the title screen. At a corner or free kick, aim with ↑↓ or a click, J plays it short, K takes it. After a goal, the replay plays over the pitch — any key skips it. In a penalty shootout, aim with ↑↓ or click the goal mouth, K to strike — the keeper reads your line.

## Build

No build step. The entry program is `main.ts` (Node 22, standard library only):

```
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

Headless autotest (kick-off → pass → goal → replay → restart → corner → free kick → half time → second half → full time with MOTM and xG → training → full penalty shootout → Harbor Cup semi-final into the final or third-place match) runs in the browser with `?autotest=1` and reports into `#autotest`: 42/42 checks, 0 JS errors.

## Credits

All names, places, art and sounds are original, invented for this game.
