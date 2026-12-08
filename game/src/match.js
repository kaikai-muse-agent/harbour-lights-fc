// The match machine: kickoff → play → goal → kickoff → full time, plus the
// stats ledger and the MVP. The clock only runs while the ball is in play.
import { MATCH_SECONDS, HALF_SECONDS, clamp, dist } from './config.js';
import { SCREENS, setupTeams, resetBallToCentre, ballCarrier, keeperOf, teamOf } from './state.js';
import { stepBall, dribbleBall } from './physics.js';
import { crowdGoal } from './crowd.js';
import { executePass, checkInterception } from './passing.js';
import { updateShot, shootBall } from './shooting.js';
import { assignSupportRuns, opponentAI, keeperAI, trapLooseBall } from './ai.js';
import { movePlayer, switchControl, tryBurst } from './players.js';
import { applyStamina } from './stamina.js';
import { recordCupResult, cupTeamById } from './cup.js';
import { awardCorner, updateSetPiece } from './setpieces.js';
import { recordReplayFrame, snapshotReplay, updateReplay } from './replay.js';

export function startMatch(state, opts = {}) {
  state.score = { HAR: 0, TID: 0 };
  state.half = 1;
  state.clock = HALF_SECONDS;
  state.cupOpponent = opts.awayTeam ?? null;
  state.xg = { HAR: 0, TID: 0 };
  state.lastShotXg = null; state.lastShotXgTimer = 0;
  state.halftimeStats = null;
  state.stats = {
    HAR: { passes: 0, passesOk: 0, shots: 0, onTarget: 0, goals: 0, possession: 0, tackles: 0, distance: 0 },
    TID: { passes: 0, passesOk: 0, shots: 0, onTarget: 0, goals: 0, possession: 0, tackles: 0, distance: 0 },
  };
  state.assists = {};
  state.confetti = [];
  state.crowd.energy = 0.25; state.crowd.cheer = 0; state.crowd.wave = 0;
  resetBallToCentre(state);
  kickoff(state, 'HAR');
}

// A cup tie: Harbour Lights play the fixture for real, the other side in
// the away slot wearing its own kit and name.
export function startCupMatch(state, entry) {
  const fixture = entry.fixture;
  const oppId = fixture.home === 'HAR' ? fixture.away : fixture.home;
  state.cupFixture = entry;
  startMatch(state, { awayTeam: cupTeamById(oppId) });
}

export function kickoff(state, teamId) {
  resetBallToCentre(state);
  setupTeams(state, state.formationIdx, state.cupOpponent ?? undefined);
  const carrier = teamOf(state, teamId).find((p) => p.role === 'MF');
  carrier.hasBall = true;
  state.ball.loose = false;
  state.ball.x = carrier.x + 14; state.ball.y = carrier.y;
  state.ball.lastTouch = carrier;
  state.possTeam = teamId;
  state.screen = SCREENS.PLAY;
  state.kickoffTimer = 0;
  state.goalScorer = null;
  state.goalTeam = null;
  state.setPiece = null;
  state.replay = null;
  state.replayBuf = [];
  if (teamId === 'HAR') switchControl(state, carrier);
  state.message = teamId === 'HAR'
    ? 'Kick-off — Harbour Lights!'
    : `Kick-off — ${state.teamNames.TID}!`;
  state.messageTimer = 1.6;
}

// Half time: freeze the first-half numbers for the interval board, then the
// away side kick off the second half.
export function endHalf(state) {
  state.halftimeStats = {
    score: { ...state.score },
    stats: JSON.parse(JSON.stringify(state.stats)),
    xg: { ...state.xg },
  };
  state.setPiece = null;
  state.screen = SCREENS.HALFTIME;
  state.audio?.whistle(false);
  state.message = '';
}

export function startSecondHalf(state) {
  state.half = 2;
  state.clock = HALF_SECONDS;
  kickoff(state, 'TID');
}

function registerGoal(state, teamId) {
  const wasLevel = state.score.HAR === state.score.TID;
  state.score[teamId]++;
  state.stats[teamId].goals++;
  const scorer = state.ball.lastTouch;
  state.goalScorer = scorer;
  state.goalTeam = teamId;
  state.goalsBy = state.goalsBy ?? {};
  if (scorer) {
    state.goalsBy[scorer.name] = (state.goalsBy[scorer.name] ?? 0) + 1;
    scorer.celebrate = 2.4;
  }
  if (state.lastPasser && state.lastPasser !== scorer) {
    state.assists[state.lastPasser.name] = (state.assists[state.lastPasser.name] ?? 0) + 1;
  }
  state.lastPasser = null;
  state.replay = snapshotReplay(state);
  state.screen = SCREENS.GOAL;
  state.goalTimer = 2.4;
  state.shot = null;
  state.pass = null;
  crowdGoal(state, teamId, wasLevel);
  state.audio?.whistle(false);
}

export function updateMatch(state, dt, input) {
  state.time += dt;
  if (state.screen === SCREENS.GOAL) {
    // Celebration first, then the replay of the goal itself — a short strip
    // of the live pitch, badged REPLAY, skippable with any key — then the
    // restart. A goal with no strip (a staged frame) plays the old way.
    if (state.replay && !state.replay.playing && !state.replay.done) {
      state.goalTimer -= dt;
      updateBallOnly(state, dt);
      if (state.goalTimer <= 0) { state.replay.playing = true; state.replay.i = 0; }
      return;
    }
    if (state.replay && state.replay.playing) {
      if (updateReplay(state, dt, input) === 'done') {
        state.replay.done = true;
        kickoff(state, state.goalTeam === 'HAR' ? 'TID' : 'HAR');
      }
      return;
    }
    state.goalTimer -= dt;
    updateBallOnly(state, dt);
    if (state.goalTimer <= 0) kickoff(state, state.goalTeam === 'HAR' ? 'TID' : 'HAR');
    return;
  }
  if (state.screen !== SCREENS.PLAY) return;

  // Clock runs while the ball is live — and through a set piece, which is
  // live play: 60 seconds a half, two halves.
  state.clock -= dt;
  if (state.clock <= 0) {
    state.clock = 0;
    if (state.half === 1) endHalf(state); else endMatch(state);
    return;
  }
  if (state.possTeam) state.stats[state.possTeam].possession += dt;
  if (state.lastShotXgTimer > 0) state.lastShotXgTimer -= dt;

  // A set piece freezes open play: the taker aims, the rest hold their
  // marks, and the kick restarts the move. The strip keeps recording —
  // a goal from a corner replays the corner too.
  if (state.setPiece) {
    recordReplayFrame(state);
    updateSetPiece(state, dt, input);
    for (const p of state.players) if (p.celebrate > 0) p.celebrate -= dt;
    return;
  }

  const diff = state.difficulty;

  // Support runs re-plan twice a second.
  state.supportTimer += dt;
  if (state.supportTimer > 0.5) { state.supportTimer = 0; assignSupportRuns(state); }

  // Controlled player.
  const me = state.controlled;
  if (me && !me.hasBall) {
    if (state.pass && state.pass.to === me) {
      movePlayer(state, me, state.ball.x - me.x, state.ball.y - me.y, dt, input.sprint);
    } else if (input.moveX || input.moveY) {
      movePlayer(state, me, input.moveX, input.moveY, dt, input.sprint);
    }
  } else if (me && me.hasBall) {
    movePlayer(state, me, input.moveX, input.moveY, dt, input.sprint);
    if (input.burst) tryBurst(state, me);
    if (input.passPressed) {
      executePass(state, me, { angle: input.faceAngle, chip: input.chip });
    }
    if (input.shootReleased && state.shotCharge > 0.05) {
      shootBall(state, me, clamp(state.shotCharge, 0.15, 1));
      state.shotCharge = 0;
    }
  }
  // AI teammates follow their support targets; the keeper holds the line.
  for (const p of state.players) {
    if (p === me || p.role === 'GK') continue;
    if (p.hasBall) continue; // AI carrier is driven by opponentAI
    if (state.pass && state.pass.to === p) {
      // Run onto the pass: meet the ball, don't watch it roll by.
      movePlayer(state, p, state.ball.x - p.x, state.ball.y - p.y, dt, false);
    } else if (p.supportTarget && p.team === state.possTeam) {
      const d = dist(p.x, p.y, p.supportTarget.x, p.supportTarget.y);
      if (d > 10) movePlayer(state, p, p.supportTarget.x - p.x, p.supportTarget.y - p.y, dt, false);
    } else if (p.team !== state.possTeam) {
      // Off the ball, drift back toward home shape.
      const d = dist(p.x, p.y, p.homeX, p.homeY);
      if (d > 30) movePlayer(state, p, p.homeX - p.x, p.homeY - p.y, dt, false);
    }
  }
  keeperAI(state, keeperOf(state, 'HAR'), dt, diff);
  keeperAI(state, keeperOf(state, 'TID'), dt, diff);
  opponentAI(state, dt, diff);
  // Pending AI pass/shot from opponentAI.
  if (state.pendingPass) {
    const pp = state.pendingPass; state.pendingPass = null;
    if (pp.player.hasBall) executePass(state, pp.player, {});
  }
  if (state.pendingShot) {
    const ps = state.pendingShot; state.pendingShot = null;
    if (ps.player.hasBall) shootBall(state, ps.player, ps.power);
  }

  // Ball: dribble at the carrier's feet, or free physics. Re-read the
  // carrier here — a pass or shot this tick will have changed who has it.
  const liveCarrier = ballCarrier(state);
  if (liveCarrier) dribbleBall(state, liveCarrier, dt);
  else {
    const ev = stepBall(state, dt, (e) => { if (e === 'bounce') state.audio?.bounce(); });
    if (ev === 'goal-HAR') registerGoal(state, 'HAR');
    else if (ev === 'goal-TID') registerGoal(state, 'TID');
    else if (ev === 'post') state.audio?.bounce();
    else if (ev === 'corner-HAR') awardCorner(state, 'HAR');
    else if (ev === 'corner-TID') awardCorner(state, 'TID');
  }
  checkInterception(state);
  trapLooseBall(state);
  updateShot(state, dt);
  for (const p of state.players) {
    applyStamina(state, p, dt);
    state.stats[p.team].distance += Math.hypot(p.vx, p.vy) * dt;
    if (p.celebrate > 0) p.celebrate -= dt;
    if (p.dive < 0) p.dive = 0;
  }
  recordReplayFrame(state);
}

function updateBallOnly(state, dt) {
  state.time += dt;
  const ev = stepBall(state, dt, null);
  void ev;
  for (const p of state.players) if (p.celebrate > 0) p.celebrate -= dt;
}

export function endMatch(state) {
  state.audio?.whistle(true);
  state.message = '';
  state.setPiece = null;
  state.mvp = computeMVP(state);
  // A cup tie hands its result to the bracket instead of the full-time sheet.
  if (state.cupFixture) { recordCupResult(state); return; }
  state.screen = SCREENS.FULLTIME;
}

export function computeMVP(state) {
  let best = null, bestScore = -1;
  for (const p of state.players) {
    const score = (state.goalsBy?.[p.name] ?? 0) * 3
      + (state.assists[p.name] ?? 0) * 2
      + (p.saves ?? 0) * 1.5
      + (p.role === 'GK' ? 0.5 : 0);
    if (score > bestScore) { bestScore = score; best = p; }
  }
  return best ?? state.controlled;
}

// ---- Training mode: five balls, a moving keeper, targets in the corners. ----
export function startTraining(state) {
  setupTeams(state, state.formationIdx);
  state.screen = SCREENS.TRAINING;
  state.train = { balls: 5, scored: 0, shot: 0, target: null };
  state.clock = MATCH_SECONDS;
  placeTrainingBall(state);
}

export function placeTrainingBall(state) {
  const shooter = state.players.find((p) => p.team === 'HAR' && p.role === 'FW');
  state.controlled = shooter;
  state.players.forEach((p) => { p.controlled = p === shooter; });
  shooter.x = 70 + 1140 * 0.68; shooter.y = 130 + 260 + (state.rand() - 0.5) * 160;
  shooter.hasBall = true;
  state.ball.x = shooter.x + 16; state.ball.y = shooter.y;
  state.ball.vx = 0; state.ball.vy = 0; state.ball.z = 0; state.ball.loose = false;
  state.ball.lastTouch = shooter;
  state.train.target = { x: 70 + 1140, y: 130 + 260 + (state.rand() < 0.5 ? -52 : 52) };
  // The keeper shuffles across the line.
  const keeper = keeperOf(state, 'TID');
  keeper.x = 70 + 1140 - 18;
  keeper.y = 130 + 260;
}

export function updateTraining(state, dt, input) {
  state.time += dt;
  const shooter = state.controlled;
  const keeper = keeperOf(state, 'TID');
  keeper.y = 130 + 260 + Math.sin(state.time * 1.4) * 52;
  keeper.x = 70 + 1140 - 18;
  if (shooter.hasBall) {
    movePlayer(state, shooter, input.moveX, input.moveY, dt, input.sprint);
    if (input.shootReleased && state.shotCharge > 0.05) {
      shootBall(state, shooter, clamp(state.shotCharge, 0.15, 1));
      state.shotCharge = 0;
      state.train.shot++;
      state.train.waiting = true;
    }
  } else {
    const ev = stepBall(state, dt, null);
    if (ev === 'goal-HAR') {
      state.train.scored++;
      state.message = 'TOP BINS! Training goal.';
      state.messageTimer = 1.6;
      state.audio?.cheer(true);
      nextTrainingBall(state);
    } else if (state.train.waiting && Math.hypot(state.ball.vx, state.ball.vy) < 60) {
      // Shot died (saved, wide, or off the woodwork): next ball.
      state.train.waiting = false;
      nextTrainingBall(state);
    }
  }
  updateShot(state, dt);
}

function nextTrainingBall(state) {
  state.train.balls--;
  state.shot = null;
  if (state.train.balls <= 0) {
    state.screen = SCREENS.FULLTIME;
    state.mvp = state.controlled;
    return;
  }
  placeTrainingBall(state);
}
