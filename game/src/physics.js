// The ball is a free physical body: it never sticks to a foot. Dribbling is
// the ball rolling at the carrier's feet; a pass or shot gives it real velocity
// and it decays with friction until someone's first touch takes it again.
import { PITCH, GOAL_HALF, BALL_R, clamp } from './config.js';

export const BALL_FRICTION = 0.985; // per 1/60 s step, on wet turf
export const BALL_STOP = 6; // px/s below which the ball is dead

// Step the ball one tick. Returns 'goal-HAR' | 'goal-TID' | 'corner-HAR' |
// 'corner-TID' | 'post' | null.
export function stepBall(state, dt, onEvent) {
  const b = state.ball;
  if (b.kickTimer > 0) b.kickTimer = Math.max(0, b.kickTimer - dt);
  const steps = Math.max(1, Math.round(dt / (1 / 60)));
  let event = null;
  for (let s = 0; s < steps; s++) {
    const f = Math.pow(BALL_FRICTION, 1);
    b.vx *= f; b.vy *= f;
    b.x += b.vx / 60; b.y += b.vy / 60;
    if (b.z > 0 || b.vz !== 0) {
      b.vz -= 520 / 60; b.z += b.vz / 60;
      if (b.z <= 0) { b.z = 0; if (Math.abs(b.vz) > 120) onEvent?.('bounce'); b.vz = 0; }
    }
    b.spin += Math.hypot(b.vx, b.vy) * 0.002;
    b.trail.push({ x: b.x, y: b.y, z: b.z });
    if (b.trail.length > 14) b.trail.shift();
    if (Math.hypot(b.vx, b.vy) < BALL_STOP) { b.vx = 0; b.vy = 0; }

    const top = PITCH.y, bottom = PITCH.y + PITCH.h;
    const cy = PITCH.y + PITCH.h / 2;
    // Goal mouths: crossing the end line inside the mouth is a goal.
    if (b.x - BALL_R <= PITCH.x && Math.abs(b.y - cy) < GOAL_HALF && b.z < 26) {
      if (b.vx < 0) { event = 'goal-TID'; break; }
    }
    if (b.x + BALL_R >= PITCH.x + PITCH.w && Math.abs(b.y - cy) < GOAL_HALF && b.z < 26) {
      if (b.vx > 0) { event = 'goal-HAR'; break; }
    }
    // Posts: the ball clips the frame and deflects.
    for (const py of [cy - GOAL_HALF, cy + GOAL_HALF]) {
      for (const px of [PITCH.x, PITCH.x + PITCH.w]) {
        const dx = b.x - px, dy = b.y - py;
        const d = Math.hypot(dx, dy);
        if (d < BALL_R + 3 && d > 0.01) {
          const nx = dx / d, ny = dy / d;
          const dot = b.vx * nx + b.vy * ny;
          if (dot < 0) { b.vx -= 2 * dot * nx; b.vy -= 2 * dot * ny; event = 'post'; onEvent?.('post'); }
        }
      }
    }
    // Sidelines and dead-ball lines: bounce back in (arcade rules, no throw-ins).
    // Except the dead-ball line outside the mouth: a ball that crosses it off
    // a defender is a corner for the attacking side.
    if (b.x + BALL_R >= PITCH.x + PITCH.w && Math.abs(b.y - cy) >= GOAL_HALF && b.vx > 0) {
      if (b.lastTouch && b.lastTouch.team === 'TID') { event = 'corner-HAR'; break; }
    }
    if (b.x - BALL_R <= PITCH.x && Math.abs(b.y - cy) >= GOAL_HALF && b.vx < 0) {
      if (b.lastTouch && b.lastTouch.team === 'HAR') { event = 'corner-TID'; break; }
    }
    if (b.y - BALL_R < top) { b.y = top + BALL_R; b.vy = Math.abs(b.vy) * 0.6; }
    if (b.y + BALL_R > bottom) { b.y = bottom - BALL_R; b.vy = -Math.abs(b.vy) * 0.6; }
    if (b.x - BALL_R < PITCH.x - 26) { b.x = PITCH.x - 26 + BALL_R; b.vx = Math.abs(b.vx) * 0.5; }
    if (b.x + BALL_R > PITCH.x + PITCH.w + 26) { b.x = PITCH.x + PITCH.w + 26 - BALL_R; b.vx = -Math.abs(b.vx) * 0.5; }
  }
  b.x = clamp(b.x, PITCH.x - 26, PITCH.x + PITCH.w + 26);
  b.y = clamp(b.y, PITCH.y, PITCH.y + PITCH.h);
  return event;
}

export function ballSpeed(state) {
  return Math.hypot(state.ball.vx, state.ball.vy);
}

// A carrier nudges the ball ahead of their feet; the ball keeps its own velocity.
export function dribbleBall(state, carrier, dt) {
  const b = state.ball;
  const dir = Math.hypot(carrier.vx, carrier.vy) > 4
    ? Math.atan2(carrier.vy, carrier.vx)
    : (carrier.team === 'HAR' ? 0 : Math.PI);
  const tx = carrier.x + Math.cos(dir) * 17;
  const ty = carrier.y + Math.sin(dir) * 17;
  b.vx = (tx - b.x) * 10 * dt + carrier.vx * 0.4;
  b.vy = (ty - b.y) * 10 * dt + carrier.vy * 0.4;
  b.x += b.vx * dt; b.y += b.vy * dt;
  b.trail.push({ x: b.x, y: b.y, z: b.z });
  if (b.trail.length > 14) b.trail.shift();
}

export function kickBall(state, fromX, fromY, angle, power, lift = 0) {
  const b = state.ball;
  b.vx = Math.cos(angle) * power;
  b.vy = Math.sin(angle) * power;
  b.vz = lift;
  b.loose = true;
  b.kickTimer = 0.35; // freshly kicked: nobody traps it for a beat
  b.trail = [{ x: b.x, y: b.y, z: b.z }];
}
