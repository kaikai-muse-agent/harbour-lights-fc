// Players: movement, the controlled-player ring, switching, and the
// stamina tiers that make a spent player visibly slower and softer.
import { PITCH, PLAYER_R, clamp, staminaTier } from './config.js';
import { PALETTE as P } from './palette.js';

export function movePlayer(state, p, dx, dy, dt, sprint) {
  const tier = staminaTier(p.stamina);
  const sprintMul = sprint && p.stamina > 1 ? 1.45 : 1;
  const sp = p.speed * tier.speed * sprintMul;
  const len = Math.hypot(dx, dy);
  if (len > 0.01) {
    p.vx = (dx / len) * sp; p.vy = (dy / len) * sp;
  } else { p.vx *= 0.8; p.vy *= 0.8; }
  p.x = clamp(p.x + p.vx * dt, PITCH.x + PLAYER_R, PITCH.x + PITCH.w - PLAYER_R);
  p.y = clamp(p.y + p.vy * dt, PITCH.y + PLAYER_R, PITCH.y + PITCH.h - PLAYER_R);
  p.run += Math.hypot(p.vx, p.vy) * dt;
  p.sprinting = sprint && len > 0.01 && p.stamina > 1;
  return sp;
}

// A short burst of pace for winning a loose ball; 4 s cooldown.
export function tryBurst(state, p) {
  if (p.burstCd > 0 || p.stamina < 15) return false;
  p.stamina -= 15;
  p.burstCd = 4;
  p.vx *= 1.9; p.vy *= 1.9;
  return true;
}

// Switch control to the teammate nearest the ball (on a turnover) or the
// nearest outfield teammate to a click point.
export function switchControl(state, toPlayer) {
  if (state.controlled) state.controlled.controlled = false;
  state.controlled = toPlayer;
  toPlayer.controlled = true;
}

export function nearestToBall(state, teamId, excludeKeeper = false) {
  const b = state.ball;
  let best = null, bd = 1e9;
  for (const p of state.players) {
    if (p.team !== teamId) continue;
    if (excludeKeeper && p.role === 'GK') continue;
    const d = Math.hypot(p.x - b.x, p.y - b.y);
    if (d < bd) { bd = d; best = p; }
  }
  return best;
}

export function drawPlayers(ctx, state) {
  // Draw in y order so closer players overlap correctly.
  const sorted = [...state.players].sort((a, b) => a.y - b.y);
  for (const p of sorted) drawPlayer(ctx, state, p);
}

function drawPlayer(ctx, state, p) {
  // Each player's kit rides on the player, so a cup side wears its own
  // colours in the away slot instead of Tidebreak teal.
  const team = {
    kit: p.kit ?? (p.team === 'HAR' ? '#F2A007' : '#12B5A5'),
    trim: p.kitTrim ?? (p.team === 'HAR' ? '#FFF3D6' : '#D8FFF8'),
    shorts: p.shorts ?? (p.team === 'HAR' ? '#1B2A4A' : '#0E2A33'),
  };
  // Shadow.
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath(); ctx.ellipse(p.x, p.y + 10, 11, 4.5, 0, 0, Math.PI * 2); ctx.fill();
  // Controlled-player ring + arrow.
  if (p.controlled) {
    ctx.strokeStyle = '#FFFFFF'; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.ellipse(p.x, p.y + 6, 18, 8, 0, 0, Math.PI * 2); ctx.stroke();
    const bob = Math.sin(state.time * 6) * 3;
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.moveTo(p.x, p.y - 30 + bob); ctx.lineTo(p.x - 7, p.y - 40 + bob); ctx.lineTo(p.x + 7, p.y - 40 + bob);
    ctx.closePath(); ctx.fill();
  }
  // A spent player is visibly dimmed on the pitch as well as slower.
  const spent = p.stamina < 30;
  if (spent) ctx.globalAlpha = 0.62;
  // Dive pose for the keeper.
  let tilt = 0;
  if (p.dive > 0) tilt = p.diveX > 0 ? 0.9 : -0.9;
  ctx.save();
  ctx.translate(p.x, p.y);
  if (tilt) ctx.rotate(tilt * 0.5);
  // Legs + body.
  ctx.fillStyle = team.shorts;
  ctx.fillRect(-5, 2, 4, 9); ctx.fillRect(1, 2, 4, 9);
  ctx.fillStyle = team.kit;
  ctx.beginPath(); ctx.arc(0, 0, PLAYER_R, 0, Math.PI * 2); ctx.fill();
  // Kit trim ring + number.
  ctx.strokeStyle = team.trim; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(0, 0, PLAYER_R - 2, 0, Math.PI * 2); ctx.stroke();
  ctx.fillStyle = '#10203A';
  ctx.font = 'bold 11px system-ui, sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(String(p.num), 0, 0.5);
  // Head.
  ctx.fillStyle = '#E8B98A';
  ctx.beginPath(); ctx.arc(0, -PLAYER_R - 5, 6.5, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#1B2A4A';
  ctx.beginPath(); ctx.arc(0, -PLAYER_R - 7, 6.5, Math.PI, Math.PI * 2); ctx.fill();
  // Celebration arms.
  if (p.celebrate > 0) {
    ctx.strokeStyle = team.kit; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(-8, -6); ctx.lineTo(-16, -20); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(8, -6); ctx.lineTo(16, -20); ctx.stroke();
  }
  ctx.restore();
  if (spent) ctx.globalAlpha = 1;
  // Exhaustion marker: a spent player huffs (visible puff + amber bar),
  // a tired one carries a TIRED tag — stamina you can see, not just a bar.
  if (p.role !== 'GK') {
    if (p.stamina < 30) {
      ctx.fillStyle = P.exhausted;
      ctx.font = 'bold 10px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('SPENT', p.x, p.y - 48);
    } else if (p.stamina < 60) {
      ctx.fillStyle = P.tired;
      ctx.font = 'bold 10px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('TIRED', p.x, p.y - 48);
    }
  }
  // Name tag under every player: all ten named players are readable on
  // the pitch. The controlled player gets the full name; the rest get the
  // surname, which is what a broadcast graphic shows.
  const label = p.controlled
    ? `${p.num} ${p.name.toUpperCase()}`
    : (p.name.split(' ')[1] ?? p.name).toUpperCase();
  ctx.fillStyle = p.controlled ? 'rgba(10,18,32,0.85)' : 'rgba(10,18,32,0.6)';
  ctx.font = 'bold 10px system-ui, sans-serif';
  const wpx = ctx.measureText(label).width + 10;
  ctx.fillRect(p.x - wpx / 2, p.y + 16, wpx, 14);
  ctx.fillStyle = p.controlled ? '#FFFFFF' : '#DCE6F5';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, p.x, p.y + 23);
}
