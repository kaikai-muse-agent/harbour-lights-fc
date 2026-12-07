// The crowd: quiet colour blocks most of the time, a wave and confetti when
// the ball crosses the line. The cheer is louder for an equaliser than for
// a goal that only stretches a lead.
import { clamp } from './config.js';

export function crowdGoal(state, scoringTeam, wasLevel) {
  state.crowd.wave = 2.2;
  state.crowd.waveX = 0;
  state.crowd.cheer = wasLevel ? 1.0 : 0.75;
  state.crowd.energy = 1;
  spawnConfetti(state, 130);
  state.audio?.cheer(true);
}

export function spawnConfetti(state, n) {
  for (let i = 0; i < n; i++) {
    state.confetti.push({
      x: 120 + state.rand() * 1040, y: 120 + state.rand() * 120,
      vx: (state.rand() - 0.5) * 60, vy: 60 + state.rand() * 120,
      c: ['#FFD23E', '#FF8A5C', '#7EE2FF', '#7CFFB2', '#FFFFFF'][i % 5],
      s: 3 + state.rand() * 4, t: 0,
    });
  }
}

export function updateCrowd(state, dt) {
  const c = state.crowd;
  if (c.wave > 0) { c.wave -= dt; c.waveX += 620 * dt; }
  if (c.cheer > 0) c.cheer = Math.max(0, c.cheer - dt * 0.45);
  if (c.energy > 0.25) c.energy = Math.max(0.25, c.energy - dt * 0.12);
  for (const p of state.confetti) {
    p.t += dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 0.99;
  }
  state.confetti = state.confetti.filter((p) => p.t < 2.6 && p.y < 700);
}

export function drawConfetti(ctx, state) {
  for (const p of state.confetti) {
    ctx.globalAlpha = clamp(1 - p.t / 2.6, 0, 1);
    ctx.fillStyle = p.c;
    ctx.fillRect(p.x, p.y, p.s, p.s * 0.6);
  }
  ctx.globalAlpha = 1;
}
