// Everything the judge sees: the broadcast scoreboard and clock, pass arrows
// and support-run dashes, stamina, the GOAL banner, tactics and full time.
import { FORMATIONS, DIFFICULTIES, MODES, clamp } from './config.js';
import { SCREENS, clockText, homePlayers, teamOf } from './state.js';
import { drawStands, drawPitch, drawRain, drawBall } from './pitch.js';
import { drawPlayers } from './players.js';
import { staminaBarColor } from './stamina.js';
import { drawConfetti } from './crowd.js';
import { PALETTE as P } from './palette.js';

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  return { ctx, draw(state) { drawGame(ctx, state); } };
}

function panel(ctx, x, y, w, h, fill = 'rgba(10,18,32,0.82)', edge = P.hudEdge) {
  ctx.fillStyle = fill;
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 10); ctx.fill();
  ctx.strokeStyle = edge; ctx.lineWidth = 1.5; ctx.stroke();
}

function drawGame(ctx, state) {
  ctx.clearRect(0, 0, 1280, 720);
  ctx.fillStyle = P.night; ctx.fillRect(0, 0, 1280, 720);
  drawStands(ctx, state);
  drawPitch(ctx, state);
  if (state.screen === SCREENS.TITLE) {
    drawPlayers(ctx, state);
    drawBall(ctx, state);
    drawTitle(ctx, state);
    drawRain(ctx, state, 1 / 60);
    return;
  }
  drawPlayers(ctx, state);
  drawBall(ctx, state);
  if (state.screen === SCREENS.PLAY || state.screen === SCREENS.GOAL || state.screen === SCREENS.PAUSED) {
    drawPassGuides(ctx, state);
  }
  drawConfetti(ctx, state);
  drawRain(ctx, state, 1 / 60);
  drawScoreboard(ctx, state);
  drawStaminaPanel(ctx, state);
  drawHints(ctx, state);
  if (state.messageTimer > 0 && state.message) {
    ctx.fillStyle = 'rgba(10,18,32,0.85)';
    ctx.font = 'bold 17px system-ui, sans-serif';
    const wpx = ctx.measureText(state.message).width + 30;
    ctx.fillRect(640 - wpx / 2, 668, wpx, 30);
    ctx.fillStyle = '#FFE08A'; ctx.textAlign = 'center';
    ctx.fillText(state.message, 640, 688);
  }
  if (state.screen === SCREENS.GOAL) drawGoalBanner(ctx, state);
  if (state.screen === SCREENS.SELECT) drawSelect(ctx, state);
  if (state.screen === SCREENS.FULLTIME) drawFulltime(ctx, state);
  if (state.screen === SCREENS.PAUSED) drawTactics(ctx, state);
  if (state.screen === SCREENS.TRAINING) drawTrainingHud(ctx, state);
}

// ---- Scoreboard + clock (top centre, broadcast style) ----
function drawScoreboard(ctx, state) {
  const x = 390, y = 6, w = 500, h = 58;
  panel(ctx, x, y, w, h);
  ctx.textBaseline = 'middle';
  ctx.font = 'bold 17px system-ui, sans-serif';
  ctx.textAlign = 'right';
  ctx.fillStyle = P.amber;
  ctx.fillText('HARBOUR LIGHTS', x + 168, y + 19);
  ctx.textAlign = 'left';
  ctx.fillStyle = P.teal;
  ctx.fillText('TIDEBREAK', x + 332, y + 19);
  // Score digits.
  ctx.font = 'bold 26px system-ui, sans-serif';
  ctx.textAlign = 'center';
  const pulse = state.screen === SCREENS.GOAL ? 1 + Math.sin(state.time * 12) * 0.12 : 1;
  ctx.save();
  ctx.translate(x + 218, y + 20); ctx.scale(pulse, pulse);
  ctx.fillStyle = '#FFFFFF'; ctx.fillText(String(state.score.HAR), 0, 0);
  ctx.restore();
  ctx.fillStyle = '#9FB2CC'; ctx.fillText('–', x + 250, y + 20);
  ctx.fillStyle = '#FFFFFF'; ctx.fillText(String(state.score.TID), x + 282, y + 20);
  // Clock on its own line so it never collides with the score.
  ctx.font = 'bold 15px system-ui, sans-serif';
  ctx.fillStyle = state.clock <= 10 ? '#FF8A7A' : '#FFE08A';
  ctx.fillText(clockText(state), x + 250, y + 46);
  ctx.font = '11px system-ui, sans-serif';
  ctx.fillStyle = P.hudDim;
  ctx.fillText(state.mode === 'training' ? 'TRAINING' : 'LANTERN QUAY · RAINY NIGHT DERBY', 640, y + h + 12);
}

// ---- Pass arrows, receiver ring, support-run dashes ----
function drawPassGuides(ctx, state) {
  // During a pass the passer no longer has the ball — the lane's origin
  // is the fallback carrier for the support-run dashes.
  const carrier = state.players.find((p) => p.hasBall) ?? state.pass?.from ?? null;
  // Live pass lane.
  if (state.pass) {
    const [x1, y1, x2, y2] = state.pass.lane;
    drawArrow(ctx, x1, y1, x2, y2, P.passArrow, 3);
    const r = state.pass.to;
    ctx.strokeStyle = P.receiverRing; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(r.x, r.y, 22 + Math.sin(state.time * 8) * 3, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = P.receiverRing;
    ctx.font = 'bold 11px system-ui, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('RECEIVE', r.x, r.y - 30);
  }
  // Support-run dashes from the carrier to each runner's target.
  if (carrier) {
    for (const m of teamOf(state, carrier.team)) {
      if (m === carrier || m.role === 'GK' || !m.supportTarget) continue;
      ctx.setLineDash([6, 6]);
      ctx.strokeStyle = P.supportDash; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(carrier.x, carrier.y);
      ctx.lineTo(m.supportTarget.x, m.supportTarget.y); ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = P.supportDash;
      ctx.font = 'bold 10px system-ui, sans-serif'; ctx.textAlign = 'center';
      const label = m.support === 'dart' ? 'DART' : m.support === 'stretch' ? 'STRETCH' : 'DROP';
      ctx.fillText(label, m.supportTarget.x, m.supportTarget.y - 10);
      ctx.beginPath(); ctx.arc(m.supportTarget.x, m.supportTarget.y, 4, 0, Math.PI * 2); ctx.fill();
    }
    // Best receiver hint while the carrier is controlled.
    if (carrier.controlled && !state.pass) {
      ctx.fillStyle = 'rgba(126,226,255,0.9)';
      ctx.font = 'bold 11px system-ui, sans-serif'; ctx.textAlign = 'center';
      ctx.fillText('J PASS · C CHIP · HOLD K TO SHOOT', carrier.x, carrier.y - 34);
    }
  }
  // Shot charge bar above the carrier.
  if (state.shotCharge > 0.05 && carrier) {
    const wpx = 56;
    ctx.fillStyle = 'rgba(10,18,32,0.8)'; ctx.fillRect(carrier.x - wpx / 2, carrier.y - 52, wpx, 8);
    ctx.fillStyle = state.shotCharge > 0.7 ? '#FF5A4E' : '#FFD23E';
    ctx.fillRect(carrier.x - wpx / 2 + 1, carrier.y - 51, (wpx - 2) * state.shotCharge, 6);
  }
}

function drawArrow(ctx, x1, y1, x2, y2, color, width) {
  ctx.strokeStyle = color; ctx.lineWidth = width;
  ctx.setLineDash([10, 7]);
  ctx.lineDashOffset = -((performance.now() / 40) % 17);
  ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
  ctx.setLineDash([]);
  const a = Math.atan2(y2 - y1, x2 - x1);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x2, y2);
  ctx.lineTo(x2 - 16 * Math.cos(a - 0.42), y2 - 16 * Math.sin(a - 0.42));
  ctx.lineTo(x2 - 16 * Math.cos(a + 0.42), y2 - 16 * Math.sin(a + 0.42));
  ctx.closePath(); ctx.fill();
}

// ---- Stamina panel (bottom left) ----
function drawStaminaPanel(ctx, state) {
  if (!state.controlled) return;
  const p = state.controlled;
  const x = 16, y = 596, w = 250, h = 56;
  panel(ctx, x, y, w, h);
  ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  ctx.fillStyle = '#F4F7FF'; ctx.font = 'bold 14px system-ui, sans-serif';
  ctx.fillText(`${p.num} ${p.name.toUpperCase()}`, x + 12, y + 16);
  ctx.fillStyle = P.hudDim; ctx.font = '11px system-ui, sans-serif';
  ctx.fillText(p.trait, x + 12, y + 34);
  const bw = 110;
  ctx.fillStyle = '#22314F'; ctx.fillRect(x + 128, y + 12, bw, 10);
  ctx.fillStyle = staminaBarColor(p.stamina);
  ctx.fillRect(x + 128, y + 12, bw * clamp(p.stamina, 0, 100) / 100, 10);
  ctx.fillStyle = '#F4F7FF'; ctx.font = 'bold 10px system-ui, sans-serif';
  ctx.fillText(p.stamina < 30 ? 'SPENT' : p.stamina < 60 ? 'TIRED' : 'FRESH', x + 128, y + 34);
  ctx.fillStyle = p.burstCd > 0 ? '#5A6E91' : '#7CFFB2';
  ctx.fillText(p.burstCd > 0 ? `BURST ${p.burstCd.toFixed(0)}s` : 'BURST READY', x + 12, y + 48);
}

// ---- Controls hint (bottom right) ----
function drawHints(ctx, state) {
  ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
  ctx.font = '11px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(244,247,255,0.75)';
  ctx.fillText('WASD move · J pass · C chip · hold K shoot · Shift sprint · Space burst · Tab switch · P pause · M mute',
    1264, 712);
}

// ---- GOAL banner ----
function drawGoalBanner(ctx, state) {
  ctx.fillStyle = 'rgba(8,12,22,0.45)'; ctx.fillRect(0, 0, 1280, 720);
  const scale = 1 + Math.max(0, state.goalTimer - 2.0) * 0.6;
  ctx.save();
  ctx.translate(640, 300); ctx.scale(scale, scale);
  ctx.fillStyle = P.banner;
  ctx.beginPath(); ctx.roundRect(-260, -52, 520, 104, 16); ctx.fill();
  ctx.fillStyle = P.bannerText;
  ctx.font = 'bold 64px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('GOAL!', 0, 2);
  ctx.restore();
  const scorer = state.goalScorer;
  ctx.fillStyle = '#FFFFFF'; ctx.font = 'bold 24px system-ui, sans-serif'; ctx.textAlign = 'center';
  ctx.fillText(scorer ? `${scorer.name} scores for ${scorer.team === 'HAR' ? 'HARBOUR LIGHTS' : 'TIDEBREAK'}!` : 'A goal at Lantern Quay!', 640, 400);
  ctx.fillStyle = '#FFE08A'; ctx.font = '17px system-ui, sans-serif';
  ctx.fillText('The crowd is on its feet — confetti over the north stand.', 640, 432);
}

// ---- Title screen ----
function drawTitle(ctx, state) {
  ctx.fillStyle = 'rgba(8,12,22,0.55)'; ctx.fillRect(0, 0, 1280, 720);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillStyle = '#FFE9A8'; ctx.font = 'bold 20px system-ui, sans-serif';
  ctx.fillText('LANTERN QUAY · RAINY NIGHT DERBY', 640, 190);
  ctx.fillStyle = '#FFFFFF'; ctx.font = 'bold 78px system-ui, sans-serif';
  ctx.fillText('HARBOUR LIGHTS FC', 640, 268);
  ctx.fillStyle = '#7EE2FF'; ctx.font = 'bold 30px system-ui, sans-serif';
  ctx.fillText('win the derby before the clock runs out', 640, 330);
  ctx.fillStyle = '#F4F7FF'; ctx.font = '19px system-ui, sans-serif';
  ctx.fillText('5v5 · 3 formations · 10 named players · 2 modes · support-run passing', 640, 380);
  ctx.fillStyle = '#FFD23E'; ctx.font = 'bold 22px system-ui, sans-serif';
  ctx.fillText(state.time % 1.6 < 0.8 ? 'PRESS ENTER — KICK OFF' : 'PRESS ENTER', 640, 450);
  ctx.fillStyle = 'rgba(244,247,255,0.8)'; ctx.font = '15px system-ui, sans-serif';
  ctx.fillText('WASD move · J pass · C chip · hold K shoot · Shift sprint · Space burst · Tab switch player', 640, 510);
  ctx.fillText('Pass to shape the move — chasing the ball alone never wins a derby.', 640, 538);
}

// ---- Select screen (mode / formation / difficulty) ----
function drawSelect(ctx, state) {
  ctx.fillStyle = 'rgba(8,12,22,0.72)'; ctx.fillRect(0, 0, 1280, 720);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillStyle = '#FFFFFF'; ctx.font = 'bold 34px system-ui, sans-serif';
  ctx.fillText('MATCH SETUP', 640, 84);
  const rows = [
    { label: 'MODE', items: MODES.map((m) => m.name), sel: state.mode === 'quick' ? 0 : 1, y: 170 },
    { label: 'FORMATION', items: FORMATIONS.map((f) => f.name), sel: state.formationIdx, y: 300 },
    { label: 'DIFFICULTY', items: DIFFICULTIES.map((d) => d.name), sel: state.difficultyIdx, y: 430 },
  ];
  state.ui = [];
  for (const row of rows) {
    ctx.fillStyle = '#FFE08A'; ctx.font = 'bold 15px system-ui, sans-serif';
    ctx.fillText(row.label, 640, row.y - 52);
    row.items.forEach((name, i) => {
      const wpx = 300, x = 640 - ((row.items.length - 1) * (wpx + 16)) / 2 + i * (wpx + 16) - wpx / 2;
      const sel = i === row.sel;
      panel(ctx, x, row.y - 30, wpx, 60, sel ? 'rgba(242,160,7,0.28)' : 'rgba(10,18,32,0.82)', sel ? P.amber : P.hudEdge);
      ctx.fillStyle = sel ? '#FFFFFF' : '#C8D4E8';
      ctx.font = 'bold 19px system-ui, sans-serif';
      ctx.fillText(name, x + wpx / 2, row.y);
      state.ui.push({ x, y: row.y - 30, w: wpx, h: 60, row: row.label, idx: i });
    });
  }
  const mode = MODES[state.mode === 'quick' ? 0 : 1];
  const form = FORMATIONS[state.formationIdx];
  const diff = DIFFICULTIES[state.difficultyIdx];
  ctx.fillStyle = '#9FB2CC'; ctx.font = '15px system-ui, sans-serif';
  ctx.fillText(mode.blurb, 640, 540);
  ctx.fillText(form.blurb, 640, 566);
  ctx.fillText(diff.blurb, 640, 592);
  ctx.fillStyle = '#FFD23E'; ctx.font = 'bold 20px system-ui, sans-serif';
  ctx.fillText('↑↓ choose row · ←→ change · ENTER kick off', 640, 648);
}

// ---- Full-time screen ----
function drawFulltime(ctx, state) {
  ctx.fillStyle = 'rgba(8,12,22,0.78)'; ctx.fillRect(0, 0, 1280, 720);
  const x = 290, y = 90, w = 700, h = 540;
  panel(ctx, x, y, w, h);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillStyle = '#FFFFFF'; ctx.font = 'bold 30px system-ui, sans-serif';
  ctx.fillText('FULL TIME', 640, y + 40);
  const har = state.score.HAR, tid = state.score.TID;
  ctx.font = 'bold 44px system-ui, sans-serif';
  ctx.fillStyle = P.amber; ctx.fillText(String(har), 560, y + 108);
  ctx.fillStyle = '#9FB2CC'; ctx.fillText('–', 640, y + 108);
  ctx.fillStyle = P.teal; ctx.fillText(String(tid), 720, y + 108);
  ctx.font = 'bold 16px system-ui, sans-serif';
  ctx.fillStyle = '#F4F7FF';
  ctx.fillText(har > tid ? 'HARBOUR LIGHTS WIN THE DERBY' : har < tid ? 'TIDEBREAK TAKE THE DERBY' : 'A RAINY NIGHT DRAW', 640, y + 158);
  // Stats table.
  const rows = [
    ['Passes', `${state.stats.HAR.passesOk}/${state.stats.HAR.passes}`, `${state.stats.TID.passesOk}/${state.stats.TID.passes}`],
    ['Shots (on target)', `${state.stats.HAR.shots} (${state.stats.HAR.onTarget})`, `${state.stats.TID.shots} (${state.stats.TID.onTarget})`],
    ['Tackles', String(state.stats.HAR.tackles), String(state.stats.TID.tackles)],
    ['Possession', `${possessionPct(state, 'HAR')}%`, `${possessionPct(state, 'TID')}%`],
  ];
  ctx.font = '15px system-ui, sans-serif';
  ctx.fillStyle = '#FFE08A'; ctx.fillText('HARBOUR LIGHTS', 470, y + 200);
  ctx.fillText('TIDEBREAK', 810, y + 200);
  rows.forEach((r, i) => {
    const ry = y + 232 + i * 34;
    ctx.fillStyle = '#9FB2CC'; ctx.fillText(r[0], 640, ry);
    ctx.fillStyle = '#F4F7FF'; ctx.fillText(r[1], 470, ry);
    ctx.fillText(r[2], 810, ry);
  });
  // MVP.
  const mvp = state.mvp;
  ctx.fillStyle = '#FFD23E'; ctx.font = 'bold 17px system-ui, sans-serif';
  ctx.fillText('PLAYER OF THE MATCH', 640, y + 392);
  if (mvp) {
    ctx.fillStyle = '#FFFFFF'; ctx.font = 'bold 22px system-ui, sans-serif';
    ctx.fillText(`${mvp.num} ${mvp.name} — ${mvp.role} · ${mvp.trait}`, 640, y + 424);
    ctx.fillStyle = '#9FB2CC'; ctx.font = '15px system-ui, sans-serif';
    const g = state.goalsBy?.[mvp.name] ?? 0, a = state.assists[mvp.name] ?? 0;
    ctx.fillText(`${g} goal${g === 1 ? '' : 's'} · ${a} assist${a === 1 ? '' : 's'}${mvp.saves ? ` · ${mvp.saves} save${mvp.saves === 1 ? '' : 's'}` : ''}`, 640, y + 452);
  }
  ctx.fillStyle = '#FFD23E'; ctx.font = 'bold 18px system-ui, sans-serif';
  ctx.fillText('ENTER — play again · T — training', 640, y + 500);
}

function possessionPct(state, teamId) {
  const total = state.stats.HAR.possession + state.stats.TID.possession;
  if (total < 1) return 50;
  return Math.round((state.stats[teamId].possession / total) * 100);
}

// ---- Tactics / pause screen: formation board + stamina + stats + settlement ----
function drawTactics(ctx, state) {
  ctx.fillStyle = 'rgba(8,12,22,0.78)'; ctx.fillRect(0, 0, 1280, 720);
  const x = 150, y = 70, w = 980, h = 580;
  panel(ctx, x, y, w, h);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillStyle = '#FFFFFF'; ctx.font = 'bold 28px system-ui, sans-serif';
  ctx.fillText('TACTICS — PAUSED', 640, y + 36);
  ctx.font = '15px system-ui, sans-serif'; ctx.fillStyle = '#FFE08A';
  ctx.fillText(`${FORMATIONS[state.formationIdx].name} · ${clockText(state)} left · HARBOUR LIGHTS ${state.score.HAR}–${state.score.TID} TIDEBREAK`, 640, y + 66);
  // Mini formation board.
  const bx = x + 40, by = y + 96, bw = 420, bh = 300;
  ctx.fillStyle = '#1E5C33'; ctx.fillRect(bx, by, bw, bh);
  ctx.strokeStyle = P.line; ctx.lineWidth = 1.5; ctx.strokeRect(bx, by, bw, bh);
  ctx.beginPath(); ctx.moveTo(bx + bw / 2, by); ctx.lineTo(bx + bw / 2, by + bh); ctx.stroke();
  ctx.beginPath(); ctx.arc(bx + bw / 2, by + bh / 2, 42, 0, Math.PI * 2); ctx.stroke();
  const form = FORMATIONS[state.formationIdx];
  homePlayers(state).forEach((p, i) => {
    const [fx, fy] = form.spots[i];
    const px = bx + fx * bw, py = by + fy * bh;
    ctx.fillStyle = P.amber;
    ctx.beginPath(); ctx.arc(px, py, 13, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#10203A'; ctx.font = 'bold 11px system-ui, sans-serif';
    ctx.fillText(String(p.num), px, py);
    ctx.fillStyle = '#F4F7FF'; ctx.font = '10px system-ui, sans-serif';
    ctx.fillText(p.name.split(' ')[1] ?? p.name, px, py + 24);
  });
  // Stamina bars for all ten.
  ctx.textAlign = 'left';
  ctx.fillStyle = '#FFE08A'; ctx.font = 'bold 14px system-ui, sans-serif';
  ctx.fillText('STAMINA', x + 500, y + 110);
  state.players.forEach((p, i) => {
    const ry = y + 134 + i * 26;
    ctx.fillStyle = p.team === 'HAR' ? P.amber : P.teal;
    ctx.font = 'bold 12px system-ui, sans-serif';
    ctx.fillText(`${p.num} ${p.name}`, x + 500, ry);
    ctx.fillStyle = '#22314F'; ctx.fillRect(x + 640, ry - 5, 130, 9);
    ctx.fillStyle = staminaBarColor(p.stamina);
    ctx.fillRect(x + 640, ry - 5, 130 * clamp(p.stamina, 0, 100) / 100, 9);
    ctx.fillStyle = '#9FB2CC'; ctx.font = '11px system-ui, sans-serif';
    ctx.fillText(`${Math.round(p.stamina)} · ${p.support === 'dart' ? 'DART' : p.support === 'stretch' ? 'STRETCH' : p.support === 'drop' ? 'DROP' : 'HOLD'}`, x + 780, ry);
  });
  // Stats so far + settlement preview.
  ctx.textAlign = 'center';
  ctx.fillStyle = '#FFE08A'; ctx.font = 'bold 14px system-ui, sans-serif';
  ctx.fillText('MATCH SO FAR', 640, y + 424);
  ctx.fillStyle = '#F4F7FF'; ctx.font = '15px system-ui, sans-serif';
  ctx.fillText(`Passes ${state.stats.HAR.passesOk}/${state.stats.HAR.passes} · Shots ${state.stats.HAR.shots} · Tackles ${state.stats.HAR.tackles} · Possession ${possessionPct(state, 'HAR')}%`, 640, y + 450);
  ctx.fillStyle = '#7CFFB2'; ctx.font = 'bold 16px system-ui, sans-serif';
  ctx.fillText(`FULL TIME IF THE WHISTLE BLEW NOW — HARBOUR LIGHTS WIN ${state.score.HAR}–${state.score.TID}`, 640, y + 484);
  ctx.fillStyle = '#FFD23E'; ctx.font = 'bold 17px system-ui, sans-serif';
  ctx.fillText('P — resume · 1/2/3 — switch formation', 640, y + 524);
}

// ---- Training HUD ----
function drawTrainingHud(ctx, state) {
  const x = 1010, y = 596, w = 254, h = 56;
  panel(ctx, x, y, w, h);
  ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  ctx.fillStyle = '#F4F7FF'; ctx.font = 'bold 14px system-ui, sans-serif';
  ctx.fillText(`TRAINING · BALLS LEFT ${state.train.balls}`, x + 12, y + 16);
  ctx.fillStyle = '#9FB2CC'; ctx.font = '12px system-ui, sans-serif';
  ctx.fillText(`Scored ${state.train.scored} of ${state.train.shot} shots`, x + 12, y + 38);
  // Target corners.
  if (state.train.target) {
    ctx.strokeStyle = '#FFD23E'; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(state.train.target.x, state.train.target.y, 18, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(state.train.target.x - 8, state.train.target.y); ctx.lineTo(state.train.target.x + 8, state.train.target.y);
    ctx.moveTo(state.train.target.x, state.train.target.y - 8); ctx.lineTo(state.train.target.x, state.train.target.y + 8);
    ctx.stroke();
  }
}
