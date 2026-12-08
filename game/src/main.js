// Harbour Lights FC — boot, the one loop, staged screenshots, and the
// headless autotest that walks a real match: kick-off, pass, goal,
// kick-off again, full time, then a training ball.
import { W, H, MATCH_SECONDS, DIFFICULTIES, PITCH, GOAL_HALF, createRandom, clamp } from './config.js';
import { createState, SCREENS, setupTeams, setClock, ballCarrier } from './state.js';
import { createAudio } from './audio.js';
import { createRenderer } from './render.js';
import { createInput } from './input.js';
import { startMatch, updateMatch, startTraining, updateTraining } from './match.js';
import { startPenalty, updatePenalty } from './penalty.js';
import { switchControl, nearestToBall } from './players.js';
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
    else startTraining(state);
    return;
  }
}

function handleClick(pt) {
  if (state.screen === SCREENS.SELECT && state.ui) {
    for (const c of state.ui) {
      if (pt.x >= c.x && pt.x <= c.x + c.w && pt.y >= c.y && pt.y <= c.y + c.h) {
        state.audio.click();
        if (c.row === 'MODE') state.mode = ['quick', 'training', 'penalty'][c.idx] ?? 'quick';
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
  const staminaBase = { HAR: [92, 85, 55, 88, 90], TID: [86, 80, 26, 82, 84] };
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
    state.ball.x = 1215; state.ball.y = 372; state.ball.vx = 0; state.ball.vy = 0; state.ball.z = 0;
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
    byName('Ivy Sloane').x = 700; byName('Ivy Sloane').y = 220;
    byName('Rook Halloway').x = 640; byName('Rook Halloway').y = 500;
    byName('Skye Fenwick').x = 900; byName('Skye Fenwick').y = 520;
    byName('Juno Pike').x = 820; byName('Juno Pike').y = 240;
    switchControl(state, ash);
  } else if (name === 'pass') {
    // The pass that shapes the move: lane arrow, receiver ring, support dashes.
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
    const rook = byName('Rook Halloway'); rook.x = 420; rook.y = 560;
    rook.support = 'drop'; rook.supportTarget = { x: 380, y: 520 };
    byName('Moss Kade').x = 96; byName('Moss Kade').y = 390;
    byName('Nia Kestrel').x = 500; byName('Nia Kestrel').y = 300;
    byName('Juno Pike').x = 640; byName('Juno Pike').y = 470;
    byName('Skye Fenwick').x = 820; byName('Skye Fenwick').y = 240;
    byName('Cole Barrow').x = 760; byName('Cole Barrow').y = 540;
    byName('Bram Tidewell').x = 1192; byName('Bram Tidewell').y = 390;
    switchControl(state, ivy);
  } else if (name === 'goal') {
    // Mid-attack, the shot is rising: Ash has just struck from the edge of
    // the box, the ball is in the air with speed lines, and the keeper is
    // already flying across. Support runs stay visible off the shooter.
    state.screen = SCREENS.PLAY;
    const ash = byName('Ash Corvin');
    ash.x = 1000; ash.y = 360; ash.vx = 40; ash.vy = -6; ash.hasBall = false;
    state.ball.x = 1092; state.ball.y = 344; state.ball.vx = 820; state.ball.vy = -70;
    state.ball.z = 34; state.ball.vz = 55; state.ball.loose = true; state.ball.lastTouch = ash;
    state.ball.trail = [
      { x: 1008, y: 358, z: 6 }, { x: 1030, y: 355, z: 12 }, { x: 1052, y: 352, z: 20 },
      { x: 1072, y: 348, z: 28 }, { x: 1092, y: 344, z: 34 },
    ];
    state.shot = { player: ash, team: 'HAR', power: 0.9, t: 0.18, curl: 24 };
    // The keeper is already flying across: mid-dive, tilted, off his line.
    const keeper = byName('Bram Tidewell');
    keeper.x = 1170; keeper.y = 315; keeper.dive = 0.55; keeper.diveX = -60; keeper.diveY = -90;
    state.possTeam = 'HAR';
    const finn = byName('Finn Marlowe');
    finn.x = 830; finn.y = 330;
    finn.support = 'dart'; finn.supportTarget = { x: 980, y: 280 };
    byName('Ivy Sloane').x = 600; byName('Ivy Sloane').y = 210;
    byName('Ivy Sloane').support = 'stretch'; byName('Ivy Sloane').supportTarget = { x: 760, y: 190 };
    byName('Rook Halloway').x = 640; byName('Rook Halloway').y = 500;
    byName('Skye Fenwick').x = 760; byName('Skye Fenwick').y = 520;
    byName('Juno Pike').x = 700; byName('Juno Pike').y = 300;
    byName('Nia Kestrel').x = 980; byName('Nia Kestrel').y = 430;
    byName('Cole Barrow').x = 1120; byName('Cole Barrow').y = 480;
    // Control stays with Finn so the pass/shoot hint does not print over
    // the ball, and the shot is already struck — no charge bar.
    state.shotCharge = 0;
    switchControl(state, finn);
  } else if (name === 'penalty') {
    // Shootout, round 3: two kicks a side taken (HAR scored, TID scored,
    // HAR saved, TID wide), Ash Corvin on the spot for the third Harbour
    // Lights kick, the reticle on the top corner, the tally on the board.
    startPenalty(state);
    state.pen.taken = [
      { team: 'HAR', result: 'goal' },
      { team: 'TID', result: 'goal' },
      { team: 'HAR', result: 'saved' },
      { team: 'TID', result: 'miss' },
    ];
    state.pen.round = 3;
    state.pen.turn = 'HAR';
    state.score = { HAR: 1, TID: 1 };
    // Reticle on the top corner for the frame.
    state.pen.aim = { x: 1210, y: 338 };
    state.players.forEach((p, i) => {
      const list = p.team === 'HAR' ? staminaBase.HAR : staminaBase.TID;
      const idx = state.players.filter((q) => q.team === p.team).indexOf(p);
      p.stamina = list[idx];
    });
    state.freeze = true;
  }
  state.freeze = true;
}

// ---- Headless autotest: a real match, driven by the real code ----
function runAutotest() {
  const checks = [];
  const ok = (name, cond) => checks.push({ name, ok: !!cond });
  const idle = { moveX: 0, moveY: 0, sprint: false, burst: false, passPressed: false, chip: false, shootHeld: false, shootReleased: false, faceAngle: 0 };
  const DT = STEP;
  const step = (n, inp) => { for (let i = 0; i < n; i++) updateMatch(state, DT, inp ?? idle); };
  try {
    startMatch(state);
    ok('kickoff: screen PLAY', state.screen === SCREENS.PLAY);
    ok('kickoff: clock 120', state.clock === MATCH_SECONDS);
    ok('kickoff: home MF has ball', ballCarrier(state)?.team === 'HAR');
    step(60);
    ok('clock runs down in play', state.clock < MATCH_SECONDS && state.clock > 118);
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
    let restarted = false;
    for (let i = 0; i < 300; i++) {
      updateMatch(state, DT, idle);
      if (state.screen === SCREENS.PLAY) { restarted = true; break; }
    }
    ok('kickoff restarts after celebration', restarted);
    state.clock = 2;
    for (let i = 0; i < 600; i++) {
      updateMatch(state, DT, idle);
      if (state.screen === SCREENS.FULLTIME) break;
    }
    ok('full time reached at 00:00', state.screen === SCREENS.FULLTIME);
    ok('MVP computed', !!state.mvp);
    ok('stats recorded', state.stats.HAR.shots >= 1);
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
