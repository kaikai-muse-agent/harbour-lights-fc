// Live expected goals: every shot is worth what its spot is worth. The
// value comes from the shot's distance to the goal and the angle the two
// posts subtend from the shooter's boots — a tap-in from the six-yard box
// is worth far more than a hopeful hit from halfway. The running totals
// ride on the scoreboard, the half-time board and the full-time sheet.
import { PITCH, GOAL_HALF, clamp, dist } from './config.js';

export function xgForShot(state, shooter) {
  const goalX = shooter.team === 'HAR' ? PITCH.x + PITCH.w : PITCH.x;
  const cy = PITCH.y + PITCH.h / 2;
  const d = dist(shooter.x, shooter.y, goalX, cy);
  // The angle the goal mouth subtends at the shooter's boots.
  const a1 = Math.atan2(cy - GOAL_HALF - shooter.y, goalX - shooter.x);
  const a2 = Math.atan2(cy + GOAL_HALF - shooter.y, goalX - shooter.x);
  const angle = Math.abs(a2 - a1);
  const value = 0.02 + angle * 0.55 * Math.exp(-d / 520);
  return clamp(value, 0.02, 0.95);
}

export function recordShotXg(state, shooter) {
  const value = xgForShot(state, shooter);
  state.xg[shooter.team] += value;
  state.lastShotXg = { team: shooter.team, value, by: shooter.name };
  state.lastShotXgTimer = 2.5;
  return value;
}

export function fmtXg(v) {
  return (Math.round(v * 100) / 100).toFixed(2);
}
