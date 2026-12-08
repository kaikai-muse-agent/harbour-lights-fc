// Team AI: support runs in three states, pressing in pairs, and a keeper
// that reads the shot line. Nobody chases the ball but the two nearest.
import { PITCH, clamp, dist } from './config.js';
import { ballCarrier, keeperOf, teamOf } from './state.js';
import { movePlayer, nearestToBall, switchControl } from './players.js';
import { awardFreeKick } from './setpieces.js';

// Off-ball teammates pick one of three support states every half second:
// STRETCH (hold the width), DART (run in behind), DROP (come short for the ball).
export function assignSupportRuns(state) {
  const carrier = ballCarrier(state);
  if (!carrier) return;
  const mates = teamOf(state, carrier.team).filter((p) => p !== carrier && p.role !== 'GK');
  const atk = carrier.team === 'HAR' ? 1 : -1;
  const ballX = state.ball.x;
  mates.forEach((p, i) => {
    const forward = atk === 1 ? p.x > ballX + 40 : p.x < ballX - 40;
    if (p.role === 'FW') {
      p.support = 'dart';
      p.supportTarget = { x: clamp(ballX + atk * 190, PITCH.x + 40, PITCH.x + PITCH.w - 40), y: p.y < 390 ? 220 : 560 };
    } else if (i % 2 === 0) {
      p.support = 'stretch';
      p.supportTarget = { x: clamp(ballX + atk * 60, PITCH.x + 60, PITCH.x + PITCH.w - 60), y: p.y < 390 ? 185 : 595 };
    } else {
      p.support = 'drop';
      p.supportTarget = { x: clamp(ballX - atk * 90, PITCH.x + 60, PITCH.x + PITCH.w - 60), y: clamp(state.ball.y + (p.y > 390 ? 70 : -70), PITCH.y + 40, PITCH.y + PITCH.h - 40) };
    }
    if (forward && p.role === 'MF' && state.rand() < 0.3) {
      p.support = 'dart';
      p.supportTarget = { x: clamp(ballX + atk * 150, PITCH.x + 40, PITCH.x + PITCH.w - 40), y: state.ball.y };
    }
  });
}

function moveToward(state, p, tx, ty, dt, speedMul = 0.8) {
  const d = dist(p.x, p.y, tx, ty);
  if (d < 6) { p.vx *= 0.8; p.vy *= 0.8; return; }
  movePlayer(state, p, tx - p.x, ty - p.y, dt, false);
  p.vx *= speedMul; p.vy *= speedMul;
}

// The keeper holds the line, shuffles with the ball, and dives at a shot.
export function keeperAI(state, keeper, dt, diff) {
  const b = state.ball;
  const gx = keeper.team === 'HAR' ? PITCH.x + 18 : PITCH.x + PITCH.w - 18;
  const cy = PITCH.y + PITCH.h / 2;
  if (state.shot && state.shot.team !== keeper.team) {
    // Read the shot line: dive toward where the ball will cross the line.
    const shot = state.shot;
    if (keeper.dive === 0) {
      const t = Math.abs((gx - b.x) / (b.vx || 1));
      const crossY = b.y + b.vy * t;
      const reach = 95 + diff.keeperSave * 90;
      if (Math.abs(crossY - cy) < GOAL_REACH && Math.abs(crossY - keeper.y) < reach) {
        keeper.dive = 0.55;
        keeper.diveX = (crossY - keeper.y) * 0.9;
        keeper.diveY = crossY - keeper.y;
      }
    }
  }
  if (keeper.dive > 0) {
    keeper.dive -= dt;
    keeper.x += keeper.diveX * dt * 2.2;
    keeper.y += keeper.diveY * dt * 2.2;
    if (keeper.dive <= 0) { keeper.dive = 0; }
    return;
  }
  const targetY = clamp(cy + (b.y - cy) * 0.35, cy - 60, cy + 60);
  moveToward(state, keeper, gx, targetY, dt, 0.7);
}
const GOAL_REACH = 62;

// Opponent decisions: press in pairs, pass when pressed, shoot in range.
export function opponentAI(state, dt, diff) {
  const carrier = ballCarrier(state);
  if (!carrier) return;
  const defending = carrier.team === 'HAR';
  const aiTeam = defending ? teamOf(state, 'TID') : teamOf(state, 'HAR');
  for (const p of aiTeam) {
    if (p.role === 'GK') continue;
    if (defending) {
      // Two nearest press; the rest hold their shape.
      const d = dist(p.x, p.y, state.ball.x, state.ball.y);
      const mates = aiTeam.filter((q) => q.role !== 'GK')
        .sort((a, b) => dist(a.x, a.y, state.ball.x, state.ball.y) - dist(b.x, b.y, state.ball.x, state.ball.y));
      if (mates[0] === p || mates[1] === p) {
        moveToward(state, p, state.ball.x, state.ball.y, dt, 1.0);
        if (d < 20 && state.rand() < diff.aiReact * dt * 2.2) tryTackle(state, p, carrier);
      } else {
        moveToward(state, p, p.homeX ?? p.x, p.homeY ?? p.y, dt, 0.55);
      }
    } else if (p === carrier) {
      // AI carrier: dribble toward goal, pass if pressed, shoot in range.
      const goalX = p.team === 'HAR' ? PITCH.x + PITCH.w : PITCH.x;
      const goalY = PITCH.y + PITCH.h / 2;
      const dGoal = dist(p.x, p.y, goalX, goalY);
      const presser = nearestToBall(state, p.team === 'HAR' ? 'TID' : 'HAR');
      const pressed = presser && dist(presser.x, presser.y, p.x, p.y) < 42;
      if (dGoal < 210 && state.rand() < diff.aiReact * dt * 1.6) {
        state.pendingShot = { player: p, power: 0.75 + state.rand() * 0.25 };
      } else if (pressed && state.rand() < diff.aiReact * dt * 2.0) {
        state.pendingPass = { player: p };
      } else {
        moveToward(state, p, goalX, goalY + (state.rand() - 0.5) * 120, dt, 0.9);
      }
    } else if (p.supportTarget) {
      moveToward(state, p, p.supportTarget.x, p.supportTarget.y, dt, 0.75);
    }
  }
}

export function tryTackle(state, tackler, carrier) {
  // A tackle wins the ball cleanly about half the time; a mistimed one
  // leaves the tackler behind for a second (the risk in pressing). A
  // mistimed tackle from behind is a foul: the whistle goes and the other
  // side takes a free kick from the spot.
  const b = state.ball;
  if (state.rand() < 0.52) {
    carrier.hasBall = false;
    tackler.hasBall = true;
    b.lastTouch = tackler;
    state.possTeam = tackler.team;
    state.stats[tackler.team].tackles++;
    state.message = `${tackler.name} wins it back!`;
    state.messageTimer = 1.4;
  } else {
    tackler.vx *= -0.6; tackler.vy *= -0.6;
    tackler.x -= Math.sign(tackler.x - carrier.x) * 14;
    const atk = carrier.team === 'HAR' ? 1 : -1;
    const fromBehind = (tackler.x - carrier.x) * atk < 0;
    if (fromBehind && !state.setPiece && state.rand() < 0.30) {
      awardFreeKick(state, carrier.team, carrier.x, carrier.y, carrier);
    }
  }
}

// First touch: a loose ball within reach is trapped by the nearest player.
// Never in the beat just after a kick — that ball belongs to its lane.
export function trapLooseBall(state) {
  const b = state.ball;
  if (!b.loose || ballCarrier(state)) return;
  if ((b.kickTimer ?? 0) > 0) return;
  if (Math.hypot(b.vx, b.vy) > 420) return; // too hot to trap
  let best = null, bd = 1e9;
  for (const p of state.players) {
    const d = dist(p.x, p.y, b.x, b.y);
    if (d < bd) { bd = d; best = p; }
  }
  if (best && bd < 24) {
    best.hasBall = true;
    b.loose = false;
    b.vx = 0; b.vy = 0;
    b.lastTouch = best;
    state.possTeam = best.team;
    state.pass = null;
    // Turnover: control jumps to the new carrier when it is the home team.
    if (best.team === 'HAR') switchControl(state, best);
  }
}
