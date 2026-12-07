// Lantern Quay at night: wet striped turf, marked areas, two goals with nets,
// floodlight glow, a crowd in the stands, and rain falling through the light.
import { PITCH, GOAL_HALF, BALL_R } from './config.js';
import { PALETTE as P } from './palette.js';

export function drawStands(ctx, state) {
  const t = state.time;
  // Top stand: tiered rows of fans under the floodlights.
  ctx.fillStyle = P.standTop;
  ctx.fillRect(0, 0, 1280, 118);
  ctx.fillStyle = '#0A1322';
  ctx.fillRect(0, 108, 1280, 10);
  const rows = 4, cols = 92;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x = 14 + c * 13.6 + (r % 2) * 6;
      const y = 22 + r * 22;
      const wave = state.crowd.wave > 0 ? Math.sin((x - state.crowd.waveX) / 60 - t * 9) : 0;
      const jump = state.crowd.wave > 0 ? Math.max(0, wave) * 9 : 0;
      const excited = state.crowd.cheer > 0.4 || state.crowd.wave > 0;
      const hue = (c * 7 + r * 13) % 3;
      ctx.fillStyle = excited
        ? ['#FFD23E', '#FF8A5C', '#7EE2FF'][hue]
        : ['#3D5A80', '#46587A', '#5A6E91'][(c + r) % 3];
      ctx.fillRect(x, y - jump, 7, 9);
    }
  }
  // Floodlight pylons and glow.
  for (const fx of [150, 640, 1130]) {
    const g = ctx.createRadialGradient(fx, 96, 4, fx, 96, 190);
    g.addColorStop(0, P.floodGlow); g.addColorStop(1, 'rgba(255,233,168,0)');
    ctx.fillStyle = g; ctx.fillRect(fx - 190, -40, 380, 260);
    ctx.fillStyle = P.flood; ctx.beginPath(); ctx.arc(fx, 14, 7, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#22314F'; ctx.fillRect(fx - 2, 20, 4, 92);
  }
  // Bottom strip: advertising boards.
  ctx.fillStyle = P.standBottom; ctx.fillRect(0, 664, 1280, 56);
  const boards = ['LANTERN QUAY', 'HARBOUR LIGHTS FC', 'TIDEBREAK ROVERS', 'RAINY NIGHT DERBY', 'MAKE.FUN CUP'];
  ctx.font = 'bold 15px system-ui, sans-serif';
  boards.forEach((b, i) => {
    ctx.fillStyle = i % 2 ? '#13233D' : '#182A47';
    ctx.fillRect(30 + i * 250, 674, 230, 30);
    ctx.fillStyle = i % 2 ? '#7EE2FF' : '#FFD23E';
    ctx.textAlign = 'center'; ctx.fillText(b, 145 + i * 250, 690);
  });
}

export function drawPitch(ctx, state) {
  const { x, y, w, h } = PITCH;
  const cx = x + w / 2, cy = y + h / 2;
  // Wet striped turf.
  for (let i = 0; i < 12; i++) {
    ctx.fillStyle = i % 2 ? P.turfA : P.turfB;
    ctx.fillRect(x + (i * w) / 12, y, w / 12 + 1, h);
  }
  // Sheen where the floodlights hit.
  const sheen = ctx.createLinearGradient(x, y, x + w, y);
  sheen.addColorStop(0, 'rgba(255,233,168,0.05)');
  sheen.addColorStop(0.5, 'rgba(255,233,168,0.10)');
  sheen.addColorStop(1, 'rgba(255,233,168,0.05)');
  ctx.fillStyle = sheen; ctx.fillRect(x, y, w, h);
  // Boundary + markings.
  ctx.strokeStyle = P.line; ctx.lineWidth = 2.5;
  ctx.strokeRect(x, y, w, h);
  ctx.beginPath(); ctx.moveTo(cx, y); ctx.lineTo(cx, y + h); ctx.stroke();
  ctx.beginPath(); ctx.arc(cx, cy, 78, 0, Math.PI * 2); ctx.stroke();
  ctx.fillStyle = P.line; ctx.beginPath(); ctx.arc(cx, cy, 4, 0, Math.PI * 2); ctx.fill();
  for (const [gx, dir] of [[x, 1], [x + w, -1]]) {
    ctx.strokeRect(gx, cy - 150, dir * 150, 300);
    ctx.strokeRect(gx, cy - 88, dir * 62, 176);
    ctx.beginPath(); ctx.arc(gx + dir * 108, cy, 3, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(gx + dir * 62, cy, 46, -Math.PI / 2.6, Math.PI / 2.6); ctx.stroke();
  }
  // Corner flags.
  ctx.fillStyle = P.banner;
  for (const [fx, fy] of [[x, y], [x + w, y], [x, y + h], [x + w, y + h]]) {
    ctx.fillRect(fx - 1, fy - 16, 2, 16);
    ctx.beginPath(); ctx.moveTo(fx + 1, fy - 16); ctx.lineTo(fx + 11, fy - 12); ctx.lineTo(fx + 1, fy - 8); ctx.fill();
  }
  drawGoals(ctx, state);
}

function drawGoals(ctx, state) {
  const { x, y, w, h } = PITCH;
  const cy = y + h / 2;
  for (const [gx, dir] of [[x, -1], [x + w, 1]]) {
    // Net.
    ctx.strokeStyle = 'rgba(240,244,255,0.75)'; ctx.lineWidth = 1;
    for (let i = 0; i <= 6; i++) {
      ctx.beginPath(); ctx.moveTo(gx + dir * i * 5, cy - GOAL_HALF); ctx.lineTo(gx + dir * i * 5, cy + GOAL_HALF); ctx.stroke();
    }
    for (let i = 0; i <= 8; i++) {
      ctx.beginPath(); ctx.moveTo(gx, cy - GOAL_HALF + i * 17.5); ctx.lineTo(gx + dir * 30, cy - GOAL_HALF + i * 17.5); ctx.stroke();
    }
    // Frame.
    ctx.strokeStyle = '#FFFFFF'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(gx, cy - GOAL_HALF); ctx.lineTo(gx + dir * 30, cy - GOAL_HALF);
    ctx.lineTo(gx + dir * 30, cy + GOAL_HALF); ctx.lineTo(gx, cy + GOAL_HALF); ctx.stroke();
  }
}

export function drawRain(ctx, state, dt) {
  ctx.strokeStyle = P.rain; ctx.lineWidth = 1;
  ctx.beginPath();
  for (const r of state.rain) {
    r.y += r.sp * dt; r.x += r.sp * dt * 0.18;
    if (r.y > 720) { r.y = -20; r.x = state.rand() * 1280; }
    if (r.x > 1280) r.x = 0;
    ctx.moveTo(r.x, r.y); ctx.lineTo(r.x - 3, r.y + r.len);
  }
  ctx.stroke();
}

export function drawBall(ctx, state) {
  const b = state.ball;
  const speed = Math.hypot(b.vx, b.vy);
  // Trail: the faster the ball, the longer the tail.
  const n = Math.min(14, Math.floor(speed / 60));
  for (let i = 0; i < n; i++) {
    const p = b.trail[b.trail.length - 1 - i];
    if (!p) break;
    ctx.globalAlpha = 0.35 * (1 - i / n);
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath(); ctx.arc(p.x, p.y - (p.z || 0), 5, 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalAlpha = 1;
  // Shadow on the turf, shrinking as the ball rises.
  const shScale = 1 - Math.min(0.6, b.z / 120);
  ctx.fillStyle = P.ballShadow;
  ctx.beginPath(); ctx.ellipse(b.x, b.y + 4, 8 * shScale, 3.5 * shScale, 0, 0, Math.PI * 2); ctx.fill();
  // Ball: white with a dark rim so it reads at speed, plus spin marks.
  const by = b.y - b.z;
  ctx.fillStyle = '#101418';
  ctx.beginPath(); ctx.arc(b.x, by, BALL_R + 1.5, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = P.ball;
  ctx.beginPath(); ctx.arc(b.x, by, BALL_R, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#1B2A4A';
  ctx.beginPath(); ctx.arc(b.x - 2 + Math.cos(b.spin) * 2, by - 2 + Math.sin(b.spin) * 2, 2.2, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(b.x + 3, by + 2, 1.6, 0, Math.PI * 2); ctx.fill();
  // Shot speed lines.
  if (state.shot && speed > 380) {
    ctx.strokeStyle = 'rgba(255,255,255,0.7)'; ctx.lineWidth = 2;
    const a = Math.atan2(b.vy, b.vx);
    for (let i = 0; i < 3; i++) {
      const off = (i - 1) * 9;
      ctx.beginPath();
      ctx.moveTo(b.x - Math.cos(a) * 14 - Math.sin(a) * off, by - Math.sin(a) * 14 + Math.cos(a) * off);
      ctx.lineTo(b.x - Math.cos(a) * 34 - Math.sin(a) * off, by - Math.sin(a) * 34 + Math.cos(a) * off);
      ctx.stroke();
    }
  }
}
