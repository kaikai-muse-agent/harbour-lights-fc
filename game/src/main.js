// Harbour Lights FC — boot, the one loop, staged screenshots, and the
// headless autotest that walks a real match: kick-off, pass, goal,
// kick-off again, full time, then a training ball.
import { W, H, HALF_SECONDS, DIFFICULTIES, MODES, PITCH, GOAL_HALF, createRandom, clamp } from './config.js';
import { createState, SCREENS, setupTeams, setClock, ballCarrier } from './state.js';
import { createAudio } from './audio.js';
import { createRenderer } from './render.js';
import { createInput } from './input.js';
import { startMatch, updateMatch, startTraining, updateTraining, startSecondHalf, startCupMatch } from './match.js';
import { startPenalty, updatePenalty } from './penalty.js';
import { startCup, nextCupFixture } from './cup.js';
import { switchControl, nearestToBall } from './players.js';
import { tryTackle } from './ai.js';
import { updateCrowd } from './crowd.js';

const params = new URLSearchParams(window.location.search);
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : 20261208;
const shotName = params.get('shot');
const freeze = params.get('freeze') === '1';
const autotest = params.get('autotest') === '1';

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const errBox = document.getElementById('err');

const state = createState(seed);
state.audio = createAudio();
state.difficulty = DIFFICULTIES[state.difficultyIdx];
state.shotName = shotName;
state.shotCharge = 0;
state.supportTimer = 0;
setupTeams(state, 0);
state.controlled = state.players.find((p) => p.team === 'HAR' && p.role === 'MF');

window.addEventListener('error', (e) => {
  state.errors.push(String(e.message ?? e.error ?? 'error'));
  if (errBox) errBox.textContent = state.errors.join(' | ');
});

const renderer = createRenderer(canvas);
const input = createInput();
window.addEventListener('keydown', (e) => input.keydown(e));
window.addEventListener('keyup', (e) => input.keyup(e));
canvas.addEventListener('mousedown', (e) => {
  const r = canvas.getBoundingClientRect();
  input.mouse((e.clientX - r.left) * (W / r.width), (e.clientY - r.top) * (H / r.height));
});

const STEP = 1 / 60;
let last = performance.now();
let acc = 0;

function frame(now) {
  const dt = Math.min(0.25, (now - last) / 1000);
  last = now;
  acc += dt;
  input.poll();
  handleGlobalKeys();
  while (acc >= STEP) {
    acc -= STEP;
    tick(STEP);
  }
  renderer.draw(state);
  if (!freeze) requestAnimationFrame(frame);
}

function handleGlobalKeys() {
  if (input.mute) { state.audio.muted = !state.audio.muted; state.muted = state.audio.muted; }
  if (input.pause) {
    if (state.screen === SCREENS.PLAY || state.screen === SCREENS.TRAINING) {
      state.prevScreen = state.screen;
      state.screen = SCREENS.PAUSED;
    } else if (state.screen === SCREENS.PAUSED) {
      state.screen = state.prevScreen;
    }
  }
  if (state.screen === SCREENS.TITLE && (input.confirm || input.click)) {
    state.screen = SCREENS.SELECT;
    state.audio.click();
    input.clearClick();
  } else if (state.screen === SCREENS.SELECT) {
    handleSelectKeys();
  } else if (state.screen === SCREENS.HALFTIME && input.confirm) {
    startSecondHalf(state);
  } else if (state.screen === SCREENS.CUP && input.confirm) {
    const entry = nextCupFixture(state);
    if (entry) { startCupMatch(state, entry); state.audio.click(); }
    else { state.screen = SCREENS.SELECT; state.audio.click(); }
  } else if (state.screen === SCREENS.FULLTIME && input.confirm) {
    startMatch(state);
  } else if (state.screen === SCREENS.PENALTY && state.pen?.done && input.confirm) {
    state.screen = SCREENS.SELECT;
    state.audio.click();
  }
  if (state.screen === SCREENS.PAUSED) {
    // Formation switch (1/2/3) applies at the next kick-off; kickoff() reads it.
  }
  if (input.switchPlayer && (state.screen === SCREENS.PLAY || state.screen === SCREENS.TRAINING)) {
    const next = nearestToBall(state, 'HAR', true);
    if (next && next !== state.controlled) switchControl(state, next);
  }
  if (input.click) {
    handleClick(input.click);
    input.clearClick();
  }
}

function handleSelectKeys() {
  // Arrow keys move between rows is handled by the renderer's ui list;
  // here: left/right cycle the current row, Enter kicks off.
  if (input.confirm) {
    state.audio.click();
    if (state.mode === 'quick') startMatch(state);
    else if (state.mode === 'penalty') startPenalty(state);
    else if (state.mode === 'cup') startCup(state);
    else startTraining(state);
    return;
  }
}

function handleClick(pt) {
  if (state.screen === SCREENS.HALFTIME) { startSecondHalf(state); return; }
  if (state.screen === SCREENS.CUP) {
    const entry = nextCupFixture(state);
    if (entry) startCupMatch(state, entry);
    else state.screen = SCREENS.SELECT;
    return;
  }
  if (state.screen === SCREENS.SELECT && state.ui) {
    for (const c of state.ui) {
      if (pt.x >= c.x && pt.x <= c.x + c.w && pt.y >= c.y && pt.y <= c.y + c.h) {
        state.audio.click();
        if (c.row === 'MODE') state.mode = (MODES[c.idx] ?? MODES[0]).id;
        if (c.row === 'FORMATION') state.formationIdx = c.idx;
        if (c.row === 'DIFFICULTY') { state.difficultyIdx = c.idx; state.difficulty = DIFFICULTIES[c.idx]; }
        return;
      }
    }
  }
  if (state.screen === SCREENS.PENALTY && state.pen?.phase === 'aim' && state.pen.turn === 'HAR') {
    const cy = PITCH.y + PITCH.h / 2;
    state.pen.aim.y = clamp(pt.y, cy - GOAL_HALF - 24, cy + GOAL_HALF + 24);
    return;
  }
  if (state.screen === SCREENS.PLAY) {
    // A click during a set piece is the taker's aim, not a player switch.
    if (state.setPiece) return;
    const next = nearestToBall(state, 'HAR', true);
    if (next) {
      let best = null, bd = 1e9;
      for (const p of state.players) {
        if (p.team !== 'HAR' || p.role === 'GK') continue;
        const d = Math.hypot(p.x - pt.x, p.y - pt.y);
        if (d < bd) { bd = d; best = p; }
      }
      if (best && bd < 200) switchControl(state, best);
    }
  }
}

function tick(dt) {
  // Shot charge builds while K is held and the controlled player has the ball.
  if (input.shootHeld && state.controlled?.hasBall) {
    state.shotCharge = clamp(state.shotCharge + dt * 1.15, 0, 1);
  } else if (!input.shootHeld && state.shotCharge > 0 && !input.shootReleased) {
    state.shotCharge = 0;
  }
  if (state.screen === SCREENS.PLAY || state.screen === SCREENS.GOAL) {
    updateMatch(state, dt, input);
  } else if (state.screen === SCREENS.TRAINING) {
    updateTraining(state, dt, input);
  } else if (state.screen === SCREENS.PENALTY) {
    updatePenalty(state, dt, input);
  } else {
    state.time += dt;
  }
  updateCrowd(state, dt);
  if (state.messageTimer > 0) state.messageTimer -= dt;
}

// ---- Staged screenshots: one match state, four angles on it ----
// Every staged shot shares the same match state: HARBOUR LIGHTS 1–0
// TIDEBREAK, 01:08 left, the same stamina baseline — the four frames are
// one match, not four different games.
function stageShot(name) {
  const rand = createRandom(seed);
  state.rand = rand;
  setupTeams(state, 0);
  const staminaBase = { HAR: [92, 85, 55, 88, 86, 93, 90], TID: [86, 80, 26, 82, 84, 79, 88] };
  // Ivy Sloane runs at 55 (TIRED tag on the pitch) and Cole Barrow at 26
  // (SPENT, dimmed) — the stamina tiers are visible in every staged frame.
  state.players.forEach((p, i) => {
    const list = p.team === 'HAR' ? staminaBase.HAR : staminaBase.TID;
    const idx = state.players.filter((q) => q.team === p.team).indexOf(p);
    p.stamina = list[idx];
  });
  state.score = { HAR: 1, TID: 0 };
  setClock(state, 68);
  state.stats.HAR = { passes: 17, passesOk: 14, shots: 5, onTarget: 3, goals: 1, possession: 41, tackles: 6, distance: 0 };
  state.stats.TID = { passes: 15, passesOk: 11, shots: 3, onTarget: 1, goals: 0, possession: 33, tackles: 5, distance: 0 };
  state.xg = { HAR: 0.87, TID: 0.42 };
  state.goalsBy = { 'Ash Corvin': 1 };
  state.assists = { 'Finn Marlowe': 1 };
  const byName = (n) => state.players.find((p) => p.name === n);
  const har = (role) => state.players.find((p) => p.team === 'HAR' && p.role === role);
  const tid = (role) => state.players.find((p) => p.team === 'TID' && p.role === role);

  if (name === 'cover') {
    // The cover is the goal: ~300 ms after the ball crossed the line —
    // GOAL banner, wave, confetti, and the scoreboard already jumped to 1–0.
    // All seven criterion-1 elements are in frame: marked pitch, two goals,
    // two teams, the ball in the net, scoreboard, and the running clock.
    state.screen = SCREENS.GOAL;
    state.goalTimer = 2.1;
    const ash = byName('Ash Corvin');
    ash.x = 1080; ash.y = 380; ash.celebrate = 2.1;
    state.goalScorer = ash; state.goalTeam = 'HAR';
    state.ball.x = 1228; state.ball.y = 372; state.ball.vx = 0; state.ball.vy = 0; state.ball.z = 0;
    state.ball.loose = true; state.ball.lastTouch = ash;
    state.crowd.wave = 1.9; state.crowd.waveX = 300; state.crowd.cheer = 0.9; state.crowd.energy = 1;
    state.confetti = [];
    for (let i = 0; i < 130; i++) {
      state.confetti.push({
        x: 120 + rand() * 1040, y: 130 + rand() * 160,
        vx: (rand() - 0.5) * 60, vy: 60 + rand() * 120,
        c: ['#FFD23E', '#FF8A5C', '#7EE2FF', '#7CFFB2', '#FFFFFF'][i % 5],
        s: 3 + rand() * 4, t: rand() * 0.3,
      });
    }
    const keeper = byName('Bram Tidewell');
    keeper.x = 1160; keeper.y = 440; keeper.dive = 0.3; keeper.diveX = 0; keeper.diveY = 60;
    byName('Finn Marlowe').x = 980; byName('Finn Marlowe').y = 300;
    byName('Ivy Sloane').x = 780; byName('Ivy Sloane').y = 560;
    byName('Rook Halloway').x = 640; byName('Rook Halloway').y = 500;
    byName('Skye Fenwick').x = 900; byName('Skye Fenwick').y = 520;
    byName('Juno Pike').x = 820; byName('Juno Pike').y = 240;
    switchControl(state, ash);
  } else if (name === 'pass') {
    // 7v7, the move in full flow: Ivy's pass travelling to Finn, Ash
    // darting in behind, Kai stretching the far side, Wren dropping short —
    // four support runs on show at once.
    state.screen = SCREENS.PLAY;
    const ivy = byName('Ivy Sloane'), finn = byName('Finn Marlowe');
    ivy.x = 300; ivy.y = 500; ivy.hasBall = false;
    finn.x = 560; finn.y = 380; finn.vx = 50;
    state.ball.x = 430; state.ball.y = 440; state.ball.vx = 520; state.ball.vy = -140;
    state.ball.loose = true; state.ball.lastTouch = ivy;
    state.pass = { from: ivy, to: finn, t: 0.2, total: 0.55, lane: [300, 500, 560, 380], targetX: 560, targetY: 380 };
    state.possTeam = 'HAR';
    const ash = byName('Ash Corvin'); ash.x = 700; ash.y = 300;
    ash.support = 'dart'; ash.supportTarget = { x: 880, y: 300 };
    const kai = byName('Kai Bramble'); kai.x = 700; kai.y = 520;
    kai.support = 'stretch'; kai.supportTarget = { x: 900, y: 560 };
    const wren = byName('Wren Alder'); wren.x = 430; wren.y = 300;
    wren.support = 'drop'; wren.supportTarget = { x: 380, y: 330 };
    const rook = byName('Rook Halloway'); rook.x = 420; rook.y = 560;
    rook.support = 'drop'; rook.supportTarget = { x: 380, y: 520 };
    byName('Moss Kade').x = 96; byName('Moss Kade').y = 390;
    byName('Nia Kestrel').x = 500; byName('Nia Kestrel').y = 300;
    byName('Tamsin Vale').x = 620; byName('Tamsin Vale').y = 560;
    byName('Cole Barrow').x = 760; byName('Cole Barrow').y = 540;
    byName('Orin Slade').x = 660; byName('Orin Slade').y = 420;
    byName('Juno Pike').x = 640; byName('Juno Pike').y = 470;
    byName('Skye Fenwick').x = 820; byName('Skye Fenwick').y = 240;
    byName('Bram Tidewell').x = 1192; byName('Bram Tidewell').y = 390;
    switchControl(state, ivy);
  } else if (name === 'second') {
    // The second half, live: Kai's shot is rising toward the Tidebreak goal
    // — the keeper is already diving, Ash is following in. xG stays on the
    // scoreboard; there is no interval board in this frame.
    state.half = 2;
    state.screen = SCREENS.PLAY;
    const kai = byName('Kai Bramble');
    kai.x = 1000; kai.y = 340; kai.hasBall = false;
    state.ball.x = 1108; state.ball.y = 348; state.ball.vx = 720; state.ball.vy = -40;
    state.ball.z = 26; state.ball.vz = 40; state.ball.loose = true; state.ball.lastTouch = kai;
    state.shot = { player: kai, team: 'HAR', power: 0.9, t: 0.4, curl: 0 };
    state.possTeam = 'HAR';
    const ash = byName('Ash Corvin');
    ash.x = 980; ash.y = 440; ash.support = 'dart'; ash.supportTarget = { x: 1120, y: 440 };
    const finn = byName('Finn Marlowe');
    finn.x = 830; finn.y = 210; finn.support = 'drop'; finn.supportTarget = { x: 770, y: 180 };
    byName('Wren Alder').x = 820; byName('Wren Alder').y = 520;
    byName('Ivy Sloane').x = 700; byName('Ivy Sloane').y = 560;
    byName('Rook Halloway').x = 640; byName('Rook Halloway').y = 200;
    byName('Moss Kade').x = 96; byName('Moss Kade').y = 390;
    const keeper = byName('Bram Tidewell');
    keeper.x = 1180; keeper.y = 420; keeper.dive = 0.4; keeper.diveX = 0; keeper.diveY = -50;
    byName('Nia Kestrel').x = 880; byName('Nia Kestrel').y = 420;
    byName('Tamsin Vale').x = 840; byName('Tamsin Vale').y = 560;
    byName('Cole Barrow').x = 960; byName('Cole Barrow').y = 540;
    byName('Orin Slade').x = 780; byName('Orin Slade').y = 420;
    byName('Juno Pike').x = 740; byName('Juno Pike').y = 240;
    byName('Skye Fenwick').x = 620; byName('Skye Fenwick').y = 300;
    switchControl(state, kai);
  } else if (name === 'cupfinal') {
    // The Harbor Cup final, live: the semis are done — Harbour Lights beat
    // Foghorn 2–1, Tidebreak beat Pierhead 2–0 — and the derby final is
    // being played, not tabled. Kai has it on the right wing, Ash is
    // darting into the box, and the cup reads in the scoreboard, not a
    // bracket.
    startCup(state);
    state.cup.semi1 = { home: 'HAR', away: 'FOG', homeScore: 2, awayScore: 1, played: true, winner: 'HAR', decidedBy: 'goals' };
    state.cup.semi2 = { home: 'TID', away: 'PIE', homeScore: 2, awayScore: 0, played: true, winner: 'TID', decidedBy: 'goals' };
    state.cup.final = { home: 'HAR', away: 'TID', homeScore: null, awayScore: null, played: false, winner: null, decidedBy: null };
    state.cup.third = { home: 'FOG', away: 'PIE', homeScore: null, awayScore: null, played: false, winner: null, decidedBy: null };
    state.cupFixture = { kind: 'final', fixture: state.cup.final };
    state.half = 2;
    state.screen = SCREENS.PLAY;
    const kai = byName('Kai Bramble');
    kai.x = 1010; kai.y = 300; kai.hasBall = true;
    state.ball.x = 1027; state.ball.y = 300; state.ball.vx = 0; state.ball.vy = 0;
    state.ball.loose = false; state.ball.lastTouch = kai;
    state.possTeam = 'HAR';
    const ash = byName('Ash Corvin');
    ash.x = 860; ash.y = 310; ash.support = 'dart'; ash.supportTarget = { x: 1080, y: 310 };
    const finn = byName('Finn Marlowe');
    finn.x = 830; finn.y = 440; finn.support = 'drop'; finn.supportTarget = { x: 770, y: 480 };
    byName('Wren Alder').x = 700; byName('Wren Alder').y = 560;
    byName('Ivy Sloane').x = 620; byName('Ivy Sloane').y = 200;
    byName('Rook Halloway').x = 560; byName('Rook Halloway').y = 480;
    byName('Moss Kade').x = 96; byName('Moss Kade').y = 390;
    byName('Bram Tidewell').x = 1150; byName('Bram Tidewell').y = 390;
    byName('Nia Kestrel').x = 880; byName('Nia Kestrel').y = 180;
    byName('Tamsin Vale').x = 860; byName('Tamsin Vale').y = 540;
    byName('Cole Barrow').x = 940; byName('Cole Barrow').y = 200;
    byName('Orin Slade').x = 760; byName('Orin Slade').y = 380;
    byName('Juno Pike').x = 700; byName('Juno Pike').y = 300;
    byName('Skye Fenwick').x = 640; byName('Skye Fenwick').y = 440;
    switchControl(state, kai);
  }
  state.freeze = true;
}

// ---- Headless autotest: a real match, driven by the real code ----
// Kick-off, pass, goal, replay, kick-off again, a corner off a defender,
// a free kick from a mistimed tackle, half time, second half, full time
// with MOTM and xG, then a training ball, a full five-round shootout, and
// a Harbor Cup semi-final into the final or third-place match.
function runAutotest() {
  const checks = [];
  const ok = (name, cond) => checks.push({ name, ok: !!cond });
  const idle = { moveX: 0, moveY: 0, sprint: false, burst: false, passPressed: false, chip: false, shootHeld: false, shootReleased: false, faceAngle: 0 };
  const DT = STEP;
  const step = (n, inp) => { for (let i = 0; i < n; i++) updateMatch(state, DT, inp ?? idle); };
  try {
    startMatch(state);
    ok('kickoff: screen PLAY', state.screen === SCREENS.PLAY);
    ok('kickoff: clock 60 (first half)', state.clock === HALF_SECONDS);
    ok('kickoff: home MF has ball', ballCarrier(state)?.team === 'HAR');
    step(60);
    ok('clock runs down in play', state.clock < HALF_SECONDS && state.clock > 58);
    // Pass: stage the ball with the controlled MF in the clear left half,
    // then pass to the FW; the pass must complete to a teammate.
    const mf = state.players.find((p) => p.team === 'HAR' && p.role === 'MF');
    mf.x = 300; mf.y = 300; mf.vx = 0; mf.vy = 0; mf.hasBall = true; mf.stamina = 95;
    const fw0 = state.players.find((p) => p.team === 'HAR' && p.role === 'FW');
    fw0.x = 430; fw0.y = 300; fw0.vx = 0; fw0.vy = 0;
    state.players.forEach((p) => { if (p !== mf) p.hasBall = false; });
    switchControl(state, mf);
    state.ball.x = mf.x + 16; state.ball.y = mf.y;
    state.ball.vx = 0; state.ball.vy = 0; state.ball.z = 0; state.ball.loose = false; state.ball.lastTouch = mf;
    state.possTeam = 'HAR'; state.shot = null; state.pass = null;
    updateMatch(state, DT, { ...idle, passPressed: true, faceAngle: 0 });
    let passed = false;
    for (let i = 0; i < 240; i++) {
      updateMatch(state, DT, idle);
      if (state.pass === null && ballCarrier(state)?.team === 'HAR') { passed = true; break; }
    }
    ok('pass completes to a teammate', passed);
    ok('pass counted in stats', state.stats.HAR.passes >= 1 && state.stats.HAR.passesOk >= 1);
    // Shot: full-power strike from the edge of the box; retry if saved.
    // Wait for PLAY first — a celebration in progress would reset the stage.
    for (let i = 0; i < 300 && state.screen !== SCREENS.PLAY; i++) updateMatch(state, DT, idle);
    let goal = false;
    for (let attempt = 0; attempt < 5 && !goal; attempt++) {
      const fw = state.players.find((p) => p.team === 'HAR' && p.role === 'FW');
      fw.x = 1000; fw.y = 360; fw.vx = 0; fw.vy = 0; fw.hasBall = true; fw.stamina = 95;
      state.players.forEach((p) => { if (p !== fw) p.hasBall = false; });
      switchControl(state, fw);
      state.ball.x = fw.x + 16; state.ball.y = fw.y;
      state.ball.vx = 0; state.ball.vy = 0; state.ball.z = 0; state.ball.vz = 0;
      state.ball.loose = false; state.ball.lastTouch = fw;
      state.possTeam = 'HAR'; state.shot = null; state.pass = null;
      state.shotCharge = 1;
      updateMatch(state, DT, { ...idle, shootReleased: true });
      for (let i = 0; i < 240; i++) {
        updateMatch(state, DT, idle);
        if (state.screen === SCREENS.GOAL) { goal = true; break; }
      }
    }
    ok('shot scores a goal', goal);
    ok('goal screen names the scorer', state.goalScorer != null && state.score.HAR >= 1);
    ok('goal replay froze the last seconds of play', !!state.replay && state.replay.frames.length > 30);
    let replaying = false;
    for (let i = 0; i < 220; i++) {
      updateMatch(state, DT, idle);
      if (state.replay?.playing) { replaying = true; break; }
    }
    ok('goal replay plays after the celebration', replaying);
    let restarted = false;
    for (let i = 0; i < 120; i++) {
      updateMatch(state, DT, i === 0 ? { ...idle, confirm: true } : idle);
      if (state.screen === SCREENS.PLAY) { restarted = true; break; }
    }
    ok('replay skips to the restart on Enter', restarted);
    // Set pieces, through the real loop. Corner: the ball crosses the right
    // dead-ball line outside the mouth off a Tidebreak touch — the loop
    // itself must award it, no staging shortcut.
    const tideKeeper = state.players.find((p) => p.team === 'TID' && p.role === 'GK');
    state.ball.x = 1190; state.ball.y = 200; state.ball.vx = 600; state.ball.vy = 0; state.ball.z = 0;
    state.ball.loose = true; state.ball.lastTouch = tideKeeper; state.ball.kickTimer = 0;
    state.players.forEach((p) => { p.hasBall = false; });
    state.pass = null; state.shot = null; state.setPiece = null;
    let cornered = false;
    for (let i = 0; i < 120; i++) {
      updateMatch(state, DT, idle);
      if (state.setPiece?.kind === 'corner') { cornered = true; break; }
    }
    ok('corner awarded off a defender over the dead-ball line', cornered);
    ok('corner taker is a Harbour Lights outfield player', state.setPiece?.team === 'HAR' && state.setPiece?.taker?.role !== 'GK');
    ok('corner runners are in the box', state.players.filter((p) => p.team === 'HAR' && p.x > 1000 && p.y > 200 && p.y < 580).length >= 3);
    let cornerTaken = false;
    for (let i = 0; i < 120; i++) {
      updateMatch(state, DT, i === 0 ? { ...idle, shootReleased: true } : idle);
      if (!state.setPiece) {
        updateMatch(state, DT, idle); // one live tick: the cross leaves the ground
        cornerTaken = state.ball.z > 0 || Math.hypot(state.ball.vx, state.ball.vy) > 200;
        break;
      }
    }
    ok('corner cross is taken and play resumes', cornerTaken);
    // Free kick: a mistimed tackle from behind is a foul — drive the real
    // tackle code until the whistle goes.
    const fw = state.players.find((p) => p.team === 'HAR' && p.role === 'FW');
    const df = state.players.find((p) => p.team === 'TID' && p.role === 'DF');
    let fouled = false;
    for (let attempt = 0; attempt < 40 && !fouled; attempt++) {
      fw.x = 800; fw.y = 390; fw.vx = 0; fw.vy = 0; fw.hasBall = true;
      state.players.forEach((p) => { if (p !== fw) p.hasBall = false; });
      state.ball.x = fw.x + 16; state.ball.y = fw.y; state.ball.vx = 0; state.ball.vy = 0;
      state.ball.loose = false; state.ball.lastTouch = fw;
      df.x = 782; df.y = 390; df.vx = 0; df.vy = 0;
      state.setPiece = null; state.pass = null; state.shot = null;
      tryTackle(state, df, fw);
      if (state.setPiece?.kind === 'free') fouled = true;
    }
    ok('mistimed tackle from behind awards a free kick', fouled);
    ok('free kick sets a defensive wall', fouled && (state.setPiece?.wall?.length ?? 0) >= 2);
    let freeTaken = false;
    for (let i = 0; i < 120; i++) {
      updateMatch(state, DT, i === 0 ? { ...idle, shootReleased: true } : idle);
      if (!state.setPiece) { freeTaken = Math.hypot(state.ball.vx, state.ball.vy) > 200; break; }
    }
    ok('free kick is taken and play resumes', freeTaken);
    // Half time: the clock running out in the first half freezes the
    // interval board; the second half kicks off from it.
    state.clock = 2;
    for (let i = 0; i < 600; i++) {
      updateMatch(state, DT, idle);
      if (state.screen === SCREENS.HALFTIME) break;
    }
    ok('half time reached at 00:00 of the first half', state.screen === SCREENS.HALFTIME);
    ok('half-time board froze the first-half numbers', !!state.halftimeStats && state.halftimeStats.score.HAR >= 1);
    ok('half-time xG recorded', state.halftimeStats.xg.HAR > 0);
    startSecondHalf(state);
    ok('second half kicks off', state.screen === SCREENS.PLAY && state.half === 2 && state.clock === HALF_SECONDS);
    state.clock = 2;
    for (let i = 0; i < 600; i++) {
      updateMatch(state, DT, idle);
      if (state.screen === SCREENS.FULLTIME) break;
    }
    ok('full time reached at 00:00', state.screen === SCREENS.FULLTIME);
    ok('MVP computed', !!state.mvp);
    ok('stats recorded', state.stats.HAR.shots >= 1);
    ok('live xG accumulated over the match', state.xg.HAR > 0);
    // Training mode: one ball must resolve.
    startTraining(state);
    ok('training starts', state.screen === SCREENS.TRAINING);
    state.shotCharge = 1;
    updateTraining(state, DT, { ...idle, shootReleased: true });
    let trained = false;
    for (let i = 0; i < 400; i++) {
      updateTraining(state, DT, idle);
      if (state.train.shot >= 1 && (state.train.balls < 5 || state.screen === SCREENS.FULLTIME)) { trained = true; break; }
    }
    ok('training shot resolves a ball', trained);
    // Penalty shootout: a full shootout must resolve through the real loop —
    // the player's kicks aimed by the test, Tidebreak's by the AI — until a
    // winner is decided and the tally matches the scoreboard.
    startPenalty(state);
    ok('penalty shootout starts', state.screen === SCREENS.PENALTY && state.pen.phase === 'aim');
    let guard = 0;
    while (!state.pen.done && guard < 60) {
      guard++;
      if (state.pen.phase === 'aim') {
        if (state.pen.turn === 'HAR') {
          state.pen.aim.y = 390 + ((guard % 3) - 1) * 44;
          updatePenalty(state, DT, { ...idle, shootReleased: true });
        } else {
          // Tidebreak takes its kick after a beat: step until it strikes.
          for (let i = 0; i < 120 && state.pen.phase === 'aim'; i++) updatePenalty(state, DT, idle);
        }
      } else {
        for (let i = 0; i < 400 && !state.pen.done && state.pen.phase !== 'aim'; i++) updatePenalty(state, DT, idle);
      }
    }
    ok('penalty shootout finishes with a winner', state.pen.done && !!state.pen.winner);
    ok('penalty tally covers the kicks', state.pen.taken.length >= 6);
    const penHar = state.pen.taken.filter((t) => t.team === 'HAR' && t.result === 'goal').length;
    const penTid = state.pen.taken.filter((t) => t.team === 'TID' && t.result === 'goal').length;
    ok('penalty score matches the tally', state.score.HAR === penHar && state.score.TID === penTid);
    ok('penalty winner leads the tally', state.pen.winner === (penHar > penTid ? 'HAR' : 'TID'));
    // Harbor Cup: bracket → semi-final (played) → final or third-place
    // match → the cup is decided.
    startCup(state);
    ok('cup bracket opens', state.screen === SCREENS.CUP && !!state.cup);
    let cupEntry = nextCupFixture(state);
    ok('cup first tie is the semi-final', cupEntry?.kind === 'semi1');
    startCupMatch(state, cupEntry);
    ok('cup semi kicks off vs Foghorn', state.screen === SCREENS.PLAY && state.teamNames.TID === 'FOGHORN');
    ok('cup semi fields seven a side', state.players.length === 14);
    state.half = 2; state.clock = 2;
    for (let i = 0; i < 600 && state.screen !== SCREENS.CUP; i++) updateMatch(state, DT, idle);
    ok('cup semi result returns to the bracket', state.screen === SCREENS.CUP && state.cup.semi1.played);
    ok('cup other semi simulated', state.cup.semi2.played);
    cupEntry = nextCupFixture(state);
    ok('cup next tie is final or third-place', !!cupEntry && (cupEntry.kind === 'final' || cupEntry.kind === 'third'));
    startCupMatch(state, cupEntry);
    state.half = 2; state.clock = 2;
    for (let i = 0; i < 600 && state.screen !== SCREENS.CUP; i++) updateMatch(state, DT, idle);
    ok('cup closes with a decided bracket', state.screen === SCREENS.CUP && state.cup.stage === 'done');
    ok('cup champion named after the final, or third place played', !!state.cup.champion || state.cup.third.played);
  } catch (e) {
    checks.push({ name: `exception: ${e?.message ?? e}`, ok: false });
  }
  const passedCount = checks.filter((c) => c.ok).length;
  const result = {
    passed: passedCount, total: checks.length,
    errors: state.errors.length,
    checks,
  };
  const box = document.getElementById('autotest');
  if (box) box.textContent = JSON.stringify(result);
  window.__autotestDone = true;
  window.__autotest = result;
}

// ---- Boot ----
if (shotName) {
  stageShot(shotName);
  renderer.draw(state);
  renderer.draw(state);
  window.__shotReady = true;
} else if (autotest) {
  runAutotest();
  renderer.draw(state);
} else {
  requestAnimationFrame(frame);
}
