// Shooting: hold to charge power, release to strike. A shot rises, bends a
// little with curl, and the keeper reads its line — it can save, parry, or
// watch it fly in. Distance and a spent leg both soften the strike.
import { PITCH, GOAL_HALF, clamp, dist, staminaTier } from './config.js';
import { keeperOf } from './state.js';
import { kickBall } from './physics.js';
import { recordShotXg } from './xg.js';

export function shootBall(state, shooter, power, opts = {}) {
  const atk = shooter.team === 'HAR' ? 1 : -1;
  const goalX = atk === 1 ? PITCH.x + PITCH.w : PITCH.x;
  const cy = PITCH.y + PITCH.h / 2;
  // Aim at the far corner from the shooter, with a little error — unless
  // the kick already picked its spot (a free kick aimed by the taker).
  const farY = shooter.y < cy ? cy + GOAL_HALF * 0.75 : cy - GOAL_HALF * 0.75;
  const aimY = opts.aimY !== undefined
    ? clamp(opts.aimY, cy - GOAL_HALF + 6, cy + GOAL_HALF - 6)
    : clamp(farY + (state.rand() - 0.5) * 34, cy - GOAL_HALF + 6, cy + GOAL_HALF - 6);
  const angle = Math.atan2(aimY - shooter.y, goalX - shooter.x);
  const tier = staminaTier(shooter.stamina);
  const dGoal = dist(shooter.x, shooter.y, goalX, cy);
  const speed = clamp((520 + power * 620) * tier.shot * (1 - Math.max(0, dGoal - 260) / 2400), 420, 1150);
  const lift = 20 + power * 90; // a charged shot rises, but stays under the bar
  shooter.hasBall = false;
  state.ball.loose = true;
  state.ball.lastTouch = shooter;
  state.stats[shooter.team].shots++;
  state.stats[shooter.team].onTarget++;
  recordShotXg(state, shooter);
  state.shot = { player: shooter, team: shooter.team, power, t: 0, curl: (state.rand() - 0.5) * 40 };
  kickBall(state, shooter.x, shooter.y, angle, speed, lift);
  state.audio?.shoot(power);
  return state.shot;
}

// While a shot is live, bend it slightly and let the keeper try to meet it.
export function updateShot(state, dt) {
  const shot = state.shot;
  if (!shot) return;
  shot.t += dt;
  const b = state.ball;
  // Curl: a late bend across the keeper's eyeline.
  const perp = Math.atan2(b.vy, b.vx) + Math.PI / 2;
  b.vx += Math.cos(perp) * shot.curl * dt;
  b.vy += Math.sin(perp) * shot.curl * dt;
  // Keeper save: if the diving keeper's gloves meet a savable ball, parry it.
  const keeper = keeperOf(state, shot.team === 'HAR' ? 'TID' : 'HAR');
  if (keeper && keeper.dive > 0) {
    const d = dist(keeper.x, keeper.y, b.x, b.y);
    const speed = Math.hypot(b.vx, b.vy);
    const diff = state.difficulty;
    const saveChance = diff ? diff.keeperSave : 0.55;
    if (d < 30 && b.z < 40 && speed < 950 && state.rand() < saveChance * dt * 30) {
      // Parry: the ball spills loose, the shot is dead, the crowd gasps.
      const away = Math.atan2(b.y - keeper.y, b.x - keeper.x);
      kickBall(state, b.x, b.y, away + (state.rand() - 0.5), 380, 90);
      state.shot = null;
      keeper.dive = 0;
      keeper.saves = (keeper.saves ?? 0) + 1;
      state.audio?.save();
      state.message = `${keeper.name} saves it!`;
      state.messageTimer = 1.4;
      return;
    }
  }
  if (Math.hypot(b.vx, b.vy) < 60 || shot.t > 2.5) state.shot = null;
}
