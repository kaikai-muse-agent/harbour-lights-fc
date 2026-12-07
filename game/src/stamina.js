// Stamina: three visible tiers. Jogging restores, sprinting drains, a burst
// costs a chunk and locks for 4 s. A spent player is slower and shoots softer.
import { clamp, staminaTier } from './config.js';

export function applyStamina(state, p, dt) {
  if (p.sprinting) p.stamina -= 9 * dt;
  else p.stamina += 4.5 * dt;
  if (p.burstCd > 0) p.burstCd -= dt;
  p.stamina = clamp(p.stamina, 0, 100);
  p.tired = p.stamina < 30;
}

export function staminaBarColor(s) {
  const t = staminaTier(s);
  return t.label === 'FRESH' ? '#7CFFB2' : t.label === 'TIRED' ? '#FFD23E' : '#FF8A7A';
}
