// Penalty shootout: the third mode, and the derby's tiebreaker. Five rounds
// a side at Lantern Quay, sudden death if level. The shooter aims inside the
// mouth with up/down (or a click on the goal) and strikes with K; the keeper
// reads the line — a right read plus a good day saves it, a corner beats him,
// and aiming outside the frame misses outright. The away kicks are taken by
// the Tidebreak AI after a beat, so a shootout is a real contest, not a demo.
import { PITCH, GOAL_HALF, clamp } from './config.js';
import { SCREENS, setupTeams, keeperOf } from './state.js';
import { kickBall, stepBall } from './physics.js';
import { crowdGoal } from './crowd.js';

export const PEN_ROUNDS = 5;
const FLIGHT_SECONDS = 0.55;
const RESULT_SECONDS = 1.3;
const AI_AIM_DELAY = 0.9;

export function startPenalty(state) {
  setupTeams(state, state.formationIdx);
  state.screen = SCREENS.PENALTY;
  state.mode = 'penalty';
  state.score = { HAR: 0, TID: 0 };
  state.pen = {
    round: 1, turn: 'HAR',
    taken: [], // {team, result: 'goal' | 'saved' | 'miss'}
    phase: 'aim', timer: 0,
    aim: { x: 0, y: 0 },
    outcome: null,
    done: false, winner: null,
    shooter: null, keeper: null,
  };
  state.shot = null;
  state.pass = null;
  state.message = '';
  state.messageTimer = 0;
  placePenaltyKick(state);
}

function placePenaltyKick(state) {
  const pen = state.pen;
  const shootingHAR = pen.turn === 'HAR';
  const cy = PITCH.y + PITCH.h / 2;
  const goalX = shootingHAR ? PITCH.x + PITCH.w : PITCH.x;
  const spotX = shootingHAR ? PITCH.x + PITCH.w - 108 : PITCH.x + 108;
  const shooter = state.players.find((p) => p.team === pen.turn && p.role === 'FW');
  const keeper = keeperOf(state, shootingHAR ? 'TID' : 'HAR');
  shooter.x = spotX; shooter.y = cy; shooter.vx = 0; shooter.vy = 0;
  shooter.hasBall = true;
  state.players.forEach((p) => { if (p !== shooter) p.hasBall = false; });
  keeper.x = shootingHAR ? PITCH.x + PITCH.w - 18 : PITCH.x + 18;
  keeper.y = cy; keeper.dive = 0; keeper.diveX = 0; keeper.diveY = 0;
  state.ball.x = shooter.x + (shootingHAR ? 16 : -16);
  state.ball.y = cy;
  state.ball.vx = 0; state.ball.vy = 0; state.ball.z = 0; state.ball.vz = 0;
  state.ball.loose = false; state.ball.lastTouch = shooter; state.ball.trail = [];
  pen.aim = { x: goalX, y: cy + (state.rand() - 0.5) * 36 };
  pen.phase = 'aim'; pen.timer = 0; pen.outcome = null;
  pen.shooter = shooter; pen.keeper = keeper;
  state.controlled = shooter;
  state.players.forEach((p) => { p.controlled = p === shooter; });
  state.possTeam = pen.turn;
  state.shot = null; state.pass = null;
}

// The kick itself: work out the outcome now (the flight is cosmetic), dive
// the keeper toward his guess, and send the ball at the aim spot.
function strikePenalty(state) {
  const pen = state.pen;
  const cy = PITCH.y + PITCH.h / 2;
  const aimOff = pen.aim.y - cy;
  const side = Math.abs(aimOff) < 16 ? 0 : Math.sign(aimOff);
  const diff = state.difficulty;
  const saveChance = diff ? diff.keeperSave : 0.55;
  let outcome;
  if (Math.abs(aimOff) > GOAL_HALF + 2) {
    outcome = 'miss';
  } else {
    // The keeper reads the line more often than not, and better keepers read
    // it better; a correct read still needs the save roll to go his way.
    const readChance = 0.45 + saveChance * 0.35;
    let keeperSide;
    if (state.rand() < readChance) keeperSide = side;
    else keeperSide = [-1, 0, 1][Math.floor(state.rand() * 3)];
    outcome = (keeperSide === side && state.rand() < saveChance) ? 'saved' : 'goal';
    const k = pen.keeper;
    k.dive = 0.6;
    k.diveX = 0;
    k.diveY = keeperSide * 62;
  }
  pen.outcome = outcome;
  const shooter = pen.shooter;
  const goalX = shooter.team === 'HAR' ? PITCH.x + PITCH.w : PITCH.x;
  const angle = Math.atan2(pen.aim.y - shooter.y, goalX - shooter.x);
  shooter.hasBall = false;
  kickBall(state, shooter.x, shooter.y, angle, 780, Math.abs(aimOff) > 46 ? 70 : 25);
  state.ball.lastTouch = shooter;
  state.audio?.shoot(0.85);
  pen.phase = 'flight';
  pen.timer = 0;
}

// The ball has arrived: record the kick, celebrate or groan, deflect a save.
function resolvePenaltyKick(state) {
  const pen = state.pen;
  const wasLevel = state.score.HAR === state.score.TID;
  pen.taken.push({ team: pen.turn, result: pen.outcome });
  if (pen.outcome === 'goal') {
    state.score[pen.turn]++;
    crowdGoal(state, pen.turn, wasLevel);
    state.message = `${pen.shooter.name} scores! ${state.score.HAR}–${state.score.TID}`;
  } else if (pen.outcome === 'saved') {
    const b = state.ball;
    kickBall(state, b.x, b.y, pen.turn === 'HAR' ? Math.PI : 0, 300, 60);
    state.audio?.save();
    state.message = `${pen.keeper.name} saves it!`;
  } else {
    state.message = `${pen.shooter.name} misses!`;
  }
  state.messageTimer = RESULT_SECONDS;
  pen.phase = 'result';
  pen.timer = 0;
}

// Decide whether the shootout is over, then set up the next kick.
function advancePenalty(state) {
  const pen = state.pen;
  const harTaken = pen.taken.filter((t) => t.team === 'HAR').length;
  const tidTaken = pen.taken.filter((t) => t.team === 'TID').length;
  const harGoals = state.score.HAR;
  const tidGoals = state.score.TID;
  const sudden = harTaken >= PEN_ROUNDS && tidTaken >= PEN_ROUNDS;
  let over = false;
  if (sudden) {
    // Sudden death only ends at the end of a pair of kicks.
    over = harTaken === tidTaken && harGoals !== tidGoals;
  } else {
    // Early clinch: one side cannot be caught with the kicks left.
    if (harGoals > tidGoals + (PEN_ROUNDS - tidTaken)) over = true;
    if (tidGoals > harGoals + (PEN_ROUNDS - harTaken)) over = true;
  }
  if (over) {
    pen.done = true;
    pen.winner = harGoals > tidGoals ? 'HAR' : 'TID';
    pen.phase = 'done';
    pen.timer = 0;
    state.mvp = state.players.find((p) => p.team === pen.winner && p.role === 'FW') ?? state.controlled;
    state.audio?.whistle(true);
    return;
  }
  pen.turn = pen.turn === 'HAR' ? 'TID' : 'HAR';
  if (pen.turn === 'HAR') pen.round++;
  placePenaltyKick(state);
}

export function updatePenalty(state, dt, input) {
  state.time += dt;
  const pen = state.pen;
  if (!pen || pen.done) return;
  const cy = PITCH.y + PITCH.h / 2;
  const keeper = pen.keeper;
  // The keeper shuffles on his line while the shooter aims, and slides
  // through a dive once he has committed.
  if (keeper.dive > 0) {
    keeper.dive -= dt;
    keeper.x += keeper.diveX * dt * 2.2;
    keeper.y += keeper.diveY * dt * 2.2;
    if (keeper.dive <= 0) keeper.dive = 0;
  } else if (pen.phase === 'aim') {
    keeper.y = cy + Math.sin(state.time * 1.3) * 26;
  }
  if (pen.phase === 'aim') {
    pen.timer += dt;
    if (pen.turn === 'HAR') {
      // Player aims: up/down moves the spot, K strikes.
      if (input.moveY) {
        pen.aim.y = clamp(pen.aim.y + input.moveY * 260 * dt, cy - GOAL_HALF - 24, cy + GOAL_HALF + 24);
      }
      if (input.shootReleased) strikePenalty(state);
    } else if (pen.timer > AI_AIM_DELAY) {
      // Tidebreak takes its kick: usually on target, sometimes wide.
      const r = state.rand();
      pen.aim.y = r < 0.12
        ? cy + (state.rand() < 0.5 ? -1 : 1) * (GOAL_HALF + 14)
        : cy + (state.rand() - 0.5) * (GOAL_HALF * 1.5);
      strikePenalty(state);
    }
  } else if (pen.phase === 'flight') {
    pen.timer += dt;
    stepBall(state, dt, null);
    if (pen.timer > FLIGHT_SECONDS) resolvePenaltyKick(state);
  } else if (pen.phase === 'result') {
    pen.timer += dt;
    if (pen.timer > RESULT_SECONDS) advancePenalty(state);
  }
}
