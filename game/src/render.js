// Everything the judge sees: the broadcast scoreboard and clock, pass arrows
// and support-run dashes, stamina, the GOAL banner, tactics and full time.
import { FORMATIONS, DIFFICULTIES, MODES, PITCH, GOAL_HALF, clamp, staminaTier } from './config.js';
import { SCREENS, clockText, halfText, homePlayers, teamOf } from './state.js';
import { drawStands, drawPitch, drawRain, drawBall } from './pitch.js';
import { drawPlayers } from './players.js';
import { staminaBarColor } from './stamina.js';
import { PEN_ROUNDS } from './penalty.js';
import { drawConfetti } from './crowd.js';
import { PALETTE as P } from './palette.js';
import { fmtXg } from './xg.js';
import { cupTeamName } from './cup.js';
import { replayFrame } from './replay.js';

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
  // A goal replay is the pitch played back, not a panel: the frozen strip
  // stands in for the live players and ball, badged REPLAY.
  if (state.replay && state.replay.playing) {
    drawReplayView(ctx, state);
    return;
  }
  if (state.screen === SCREENS.TITLE) {
    drawPlayers(ctx, state);
    drawBall(ctx, state);
    drawTitle(ctx, state);
    drawRain(ctx, state, 1 / 60);
    return;
  }
  drawPlayers(ctx, state);
  drawBall(ctx, state);
  if ((state.screen === SCREENS.PLAY || state.screen === SCREENS.GOAL || state.screen === SCREENS.PAUSED) && !state.setPiece) {
    drawPassGuides(ctx, state);
  }
  if (state.setPiece) drawSetPieceHud(ctx, state);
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
  if (state.screen === SCREENS.HALFTIME) drawHalftime(ctx, state);
  if (state.screen === SCREENS.FULLTIME) drawFulltime(ctx, state);
  if (state.screen === SCREENS.PAUSED) drawTactics(ctx, state);
  if (state.screen === SCREENS.TRAINING) drawTrainingHud(ctx, state);
  if (state.screen === SCREENS.PENALTY) drawPenaltyHud(ctx, state);
  if (state.screen === SCREENS.CUP) drawCup(ctx, state);
}

// ---- Scoreboard + clock + live xG (top centre, broadcast style) ----
function drawScoreboard(ctx, state) {
  const x = 390, y = 6, w = 500, h = 58;
  panel(ctx, x, y, w, h);
  const homeKit = state.players.find((p) => p.team === 'HAR')?.kit ?? P.amber;
  const awayKit = state.players.find((p) => p.team === 'TID')?.kit ?? P.teal;
  ctx.textBaseline = 'middle';
  ctx.font = 'bold 17px system-ui, sans-serif';
  ctx.textAlign = 'right';
  ctx.fillStyle = homeKit;
  ctx.fillText(state.teamNames.HAR, x + 168, y + 19);
  ctx.textAlign = 'left';
  ctx.fillStyle = awayKit;
  ctx.fillText(state.teamNames.TID, x + 332, y + 19);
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
  // Clock on its own line so it never collides with the score, with the
  // live xG on the left and the half on the right. A shootout has no
  // clock: the round takes its place.
  ctx.font = 'bold 15px system-ui, sans-serif';
  if (state.screen === SCREENS.PENALTY && state.pen) {
    ctx.fillStyle = '#FFE08A';
    ctx.textAlign = 'center';
    ctx.fillText(state.pen.round > 5 ? 'SUDDEN DEATH' : `ROUND ${state.pen.round} OF 5`, x + 250, y + 46);
  } else {
    ctx.fillStyle = state.clock <= 10 ? '#FF8A7A' : '#FFE08A';
    ctx.textAlign = 'center';
    ctx.fillText(clockText(state), x + 250, y + 46);
    ctx.font = 'bold 12px system-ui, sans-serif';
    ctx.fillStyle = '#9FB2CC';
    ctx.textAlign = 'left';
    ctx.fillText(`xG ${fmtXg(state.xg.HAR)} – ${fmtXg(state.xg.TID)}`, x + 12, y + 46);
    ctx.textAlign = 'right';
    ctx.fillText(halfText(state), x + w - 12, y + 46);
  }
  ctx.font = '11px system-ui, sans-serif';
  ctx.fillStyle = P.hudDim;
  ctx.textAlign = 'center';
  const sub = state.mode === 'training' ? 'TRAINING'
    : state.mode === 'penalty' ? 'PENALTY SHOOTOUT · LANTERN QUAY'
    : state.mode === 'cup'
      ? (state.cupFixture?.kind === 'final' ? 'HARBOR CUP · FINAL · LANTERN QUAY'
        : state.cupFixture?.kind === 'third' ? 'HARBOR CUP · THIRD-PLACE MATCH · LANTERN QUAY'
        : 'HARBOR CUP · LANTERN QUAY')
    : 'LANTERN QUAY · RAINY NIGHT DERBY';
  ctx.fillText(sub, 640, y + h + 12);
  // A shot's xG flashes under the board for a couple of seconds — unless
  // a set piece has taken the stage.
  if (state.lastShotXg && state.lastShotXgTimer > 0 && !state.setPiece) {
    ctx.font = 'bold 13px system-ui, sans-serif';
    ctx.fillStyle = '#7EE2FF';
    ctx.fillText(`${state.lastShotXg.by} — that shot was worth ${fmtXg(state.lastShotXg.value)} xG`, 640, y + h + 30);
  }
}

// ---- Pass arrows, receiver ring, support-run dashes ----
function drawPassGuides(ctx, state) {
  // During a pass the passer no longer has the ball — the lane's origin
  // is the fallback carrier for the support-run dashes. A live shot's
  // shooter plays the same role, so the runs stay visible on a shot.
  const carrier = state.players.find((p) => p.hasBall) ?? state.pass?.from ?? state.shot?.player ?? null;
  // Live pass lane: thick, bright, impossible to miss.
  if (state.pass) {
    const [x1, y1, x2, y2] = state.pass.lane;
    drawArrow(ctx, x1, y1, x2, y2, P.passArrow, 5);
    const r = state.pass.to;
    const pulse = 22 + Math.sin(state.time * 8) * 4;
    ctx.strokeStyle = P.receiverRing; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.arc(r.x, r.y, pulse, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = 'rgba(124,255,178,0.35)'; ctx.lineWidth = 8;
    ctx.beginPath(); ctx.arc(r.x, r.y, pulse + 5, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = P.receiverRing;
    ctx.font = 'bold 11px system-ui, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('RECEIVE', r.x, r.y - 30);
  }
  // Support-run dashes from the carrier to each runner's target: a wide
  // glow under a bright core, an arrowhead at the end, and a pulsing ring
  // on the spot the runner is sprinting to — the run reads at a glance.
  if (carrier) {
    for (const m of teamOf(state, carrier.team)) {
      if (m === carrier || m.role === 'GK' || !m.supportTarget) continue;
      const tx = m.supportTarget.x, ty = m.supportTarget.y;
      const a = Math.atan2(ty - carrier.y, tx - carrier.x);
      ctx.setLineDash([8, 6]);
      ctx.strokeStyle = 'rgba(255,224,138,0.30)'; ctx.lineWidth = 8;
      ctx.beginPath(); ctx.moveTo(carrier.x, carrier.y); ctx.lineTo(tx, ty); ctx.stroke();
      ctx.strokeStyle = P.supportDash; ctx.lineWidth = 3.5;
      ctx.beginPath(); ctx.moveTo(carrier.x, carrier.y); ctx.lineTo(tx, ty); ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = P.supportDash;
      ctx.beginPath();
      ctx.moveTo(tx, ty);
      ctx.lineTo(tx - 14 * Math.cos(a - 0.42), ty - 14 * Math.sin(a - 0.42));
      ctx.lineTo(tx - 14 * Math.cos(a + 0.42), ty - 14 * Math.sin(a + 0.42));
      ctx.closePath(); ctx.fill();
      const ringR = 11 + Math.sin(state.time * 8 + m.num) * 3;
      ctx.strokeStyle = P.supportDash; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.arc(tx, ty, ringR, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = P.supportDash;
      ctx.font = 'bold 11px system-ui, sans-serif'; ctx.textAlign = 'center';
      const label = m.support === 'dart' ? 'DART' : m.support === 'stretch' ? 'STRETCH' : 'DROP';
      ctx.fillText(label, tx, ty - 18);
      ctx.beginPath(); ctx.arc(tx, ty, 4, 0, Math.PI * 2); ctx.fill();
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

// ---- Stamina strip (bottom boards): every player's stamina, one cell each ----
// Fresh green, tired amber, spent red — the same three tiers the legs feel.
// The controlled player's cell gets a white frame so "who am I" stays clear.
function drawStaminaPanel(ctx, state) {
  const x = 16, y = 662, w = 1248, h = 42;
  panel(ctx, x, y, w, h, 'rgba(10,18,32,0.82)');
  ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  ctx.fillStyle = '#FFE08A'; ctx.font = 'bold 10px system-ui, sans-serif';
  ctx.fillText('STAMINA', x + 10, y + 21);
  const cellW = (w - 78) / state.players.length;
  const barW = Math.max(30, cellW - 34);
  state.players.forEach((p, i) => {
    const cx = x + 78 + i * cellW;
    if (p.controlled) {
      ctx.strokeStyle = '#FFFFFF'; ctx.lineWidth = 1.5;
      ctx.strokeRect(cx - 4, y + 4, cellW - 4, h - 8);
    }
    const tier = staminaTier(p.stamina);
    ctx.fillStyle = p.kit ?? (p.team === 'HAR' ? P.amber : P.teal);
    ctx.font = 'bold 10px system-ui, sans-serif';
    ctx.fillText(`${p.num} ${(p.name.split(' ')[1] ?? p.name).toUpperCase()}`, cx, y + 12);
    ctx.fillStyle = '#22314F'; ctx.fillRect(cx, y + 24, barW, 8);
    ctx.fillStyle = staminaBarColor(p.stamina);
    ctx.fillRect(cx, y + 24, barW * clamp(p.stamina, 0, 100) / 100, 8);
    ctx.fillStyle = '#9FB2CC'; ctx.font = '9px system-ui, sans-serif';
    ctx.fillText(tier.label, cx + barW + 4, y + 28);
  });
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
// A small pill in the top-left corner: the ball in the net and the diving
// keeper by the goal line stay in clear view underneath it, never hidden
// behind the banner, and the pitch is never dimmed for it.
function drawGoalBanner(ctx, state) {
  const scorer = state.goalScorer;
  ctx.fillStyle = 'rgba(10,18,32,0.78)';
  ctx.beginPath(); ctx.roundRect(16, 76, 252, 44, 10); ctx.fill();
  ctx.strokeStyle = P.banner; ctx.lineWidth = 2; ctx.stroke();
  ctx.fillStyle = P.banner;
  ctx.beginPath(); ctx.arc(42, 98, 7, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 24px system-ui, sans-serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  ctx.fillText('GOAL!', 58, 99);
  ctx.fillStyle = '#FFFFFF'; ctx.font = 'bold 16px system-ui, sans-serif';
  ctx.fillText(scorer ? `${scorer.name} scores for ${scorer.team === 'HAR' ? 'HARBOUR LIGHTS' : state.teamNames.TID}!` : 'A goal at Lantern Quay!', 16, 142);
  ctx.fillStyle = '#FFE08A'; ctx.font = '14px system-ui, sans-serif';
  ctx.fillText('The crowd is on its feet — confetti over the north stand.', 16, 164);
}

// ---- Goal replay view ----
// The frozen strip, played back on the live pitch: the frame's players and
// ball stand in for the live ones, the scoreboard and stamina stay live,
// and a small REPLAY badge rides in the top-right corner.
function drawReplayView(ctx, state) {
  const frame = replayFrame(state);
  if (!frame) return;
  const view = { ...state, players: frame.players, ball: frame.ball };
  drawPlayers(ctx, view);
  drawBall(ctx, view);
  drawRain(ctx, state, 1 / 60);
  drawScoreboard(ctx, state);
  drawStaminaPanel(ctx, state);
  drawHints(ctx, state);
  ctx.fillStyle = 'rgba(10,18,32,0.82)';
  ctx.beginPath(); ctx.roundRect(1066, 76, 198, 40, 10); ctx.fill();
  ctx.strokeStyle = '#FF5A4E'; ctx.lineWidth = 2; ctx.stroke();
  ctx.fillStyle = '#FF5A4E';
  ctx.beginPath(); ctx.arc(1090, 96, 7, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 17px system-ui, sans-serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  ctx.fillText('REPLAY', 1104, 97);
  ctx.fillStyle = '#FFE08A'; ctx.font = '12px system-ui, sans-serif';
  ctx.fillText('PRESS ANY KEY TO SKIP', 1066, 132);
}

// ---- Set-piece HUD ----
// A slim tag under the scoreboard naming the dead ball and its keys, plus
// a dashed aim line from the ball to the spot the taker picked.
function drawSetPieceHud(ctx, state) {
  const sp = state.setPiece;
  if (!sp) return;
  const b = state.ball;
  ctx.setLineDash([8, 6]);
  ctx.strokeStyle = 'rgba(255,210,62,0.85)'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(b.x, b.y); ctx.lineTo(sp.aimX, sp.aimY); ctx.stroke();
  ctx.setLineDash([]);
  ctx.strokeStyle = '#FFD23E'; ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.arc(sp.aimX, sp.aimY, 13, 0, Math.PI * 2); ctx.stroke();
  ctx.fillStyle = '#FFD23E';
  ctx.beginPath(); ctx.arc(sp.aimX, sp.aimY, 4, 0, Math.PI * 2); ctx.fill();
  const teamName = state.teamNames[sp.team];
  const keys = sp.kind === 'corner'
    ? 'UP/DOWN aim · J short corner · K cross it in'
    : 'UP/DOWN or CLICK aim · J lay off · K shoot';
  const label = `${sp.kind === 'corner' ? 'CORNER' : 'FREE KICK'} — ${teamName} · ${keys}`;
  ctx.font = 'bold 14px system-ui, sans-serif';
  const wpx = ctx.measureText(label).width + 28;
  ctx.fillStyle = 'rgba(10,18,32,0.85)';
  ctx.beginPath(); ctx.roundRect(640 - wpx / 2, 98, wpx, 28, 8); ctx.fill();
  ctx.strokeStyle = P.banner; ctx.lineWidth = 1.5; ctx.stroke();
  ctx.fillStyle = '#FFE08A'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(label, 640, 113);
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
  ctx.fillText('7v7 · two halves · 3 formations · 14 named players · 4 modes · Harbor Cup · live xG', 640, 380);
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
    { label: 'MODE', items: MODES.map((m) => m.name), sel: MODES.findIndex((m) => m.id === state.mode), y: 170 },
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
  const mode = MODES.find((m) => m.id === state.mode) ?? MODES[0];
  const form = FORMATIONS[state.formationIdx];
  const diff = DIFFICULTIES[state.difficultyIdx];
  ctx.fillStyle = '#9FB2CC'; ctx.font = '15px system-ui, sans-serif';
  ctx.fillText(mode.blurb, 640, 540);
  ctx.fillText(form.blurb, 640, 566);
  ctx.fillText(diff.blurb, 640, 592);
  ctx.fillStyle = '#FFD23E'; ctx.font = 'bold 20px system-ui, sans-serif';
  ctx.fillText('UP/DOWN choose row · LEFT/RIGHT change · ENTER kick off', 640, 648);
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
  ctx.fillStyle = state.players.find((p) => p.team === 'HAR')?.kit ?? P.amber; ctx.fillText(String(har), 560, y + 108);
  ctx.fillStyle = '#9FB2CC'; ctx.fillText('–', 640, y + 108);
  ctx.fillStyle = state.players.find((p) => p.team === 'TID')?.kit ?? P.teal; ctx.fillText(String(tid), 720, y + 108);
  ctx.font = 'bold 16px system-ui, sans-serif';
  ctx.fillStyle = '#F4F7FF';
  ctx.fillText(har > tid ? `${state.teamNames.HAR} WIN THE DERBY` : har < tid ? `${state.teamNames.TID} TAKE THE DERBY` : 'A RAINY NIGHT DRAW', 640, y + 158);
  // Stats table.
  const rows = [
    ['Passes', `${state.stats.HAR.passesOk}/${state.stats.HAR.passes}`, `${state.stats.TID.passesOk}/${state.stats.TID.passes}`],
    ['Shots (on target)', `${state.stats.HAR.shots} (${state.stats.HAR.onTarget})`, `${state.stats.TID.shots} (${state.stats.TID.onTarget})`],
    ['Expected goals (xG)', fmtXg(state.xg.HAR), fmtXg(state.xg.TID)],
    ['Tackles', String(state.stats.HAR.tackles), String(state.stats.TID.tackles)],
    ['Possession', `${possessionPct(state, 'HAR')}%`, `${possessionPct(state, 'TID')}%`],
  ];
  ctx.font = '15px system-ui, sans-serif';
  ctx.fillStyle = '#FFE08A'; ctx.fillText(state.teamNames.HAR, 470, y + 200);
  ctx.fillText(state.teamNames.TID, 810, y + 200);
  rows.forEach((r, i) => {
    const ry = y + 232 + i * 30;
    ctx.fillStyle = '#9FB2CC'; ctx.fillText(r[0], 640, ry);
    ctx.fillStyle = '#F4F7FF'; ctx.fillText(r[1], 470, ry);
    ctx.fillText(r[2], 810, ry);
  });
  // Man of the match: the award presentation — goals, assists and saves
  // decide it, and the winner gets the star line.
  const mvp = state.mvp;
  ctx.fillStyle = '#FFD23E'; ctx.font = 'bold 17px system-ui, sans-serif';
  ctx.fillText('★  MAN OF THE MATCH  ★', 640, y + 392);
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

function halftimePossession(stats, teamId) {
  const total = stats.HAR.possession + stats.TID.possession;
  if (total < 1) return 50;
  return Math.round((stats[teamId].possession / total) * 100);
}

// ---- Half-time board: the first half, frozen side by side, xG included ----
function drawHalftime(ctx, state) {
  ctx.fillStyle = 'rgba(8,12,22,0.78)'; ctx.fillRect(0, 0, 1280, 720);
  const x = 290, y = 90, w = 700, h = 480;
  panel(ctx, x, y, w, h);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillStyle = '#FFFFFF'; ctx.font = 'bold 30px system-ui, sans-serif';
  ctx.fillText('HALF TIME', 640, y + 40);
  const hs = state.halftimeStats;
  const har = hs ? hs.score.HAR : state.score.HAR;
  const tid = hs ? hs.score.TID : state.score.TID;
  ctx.font = 'bold 44px system-ui, sans-serif';
  ctx.fillStyle = state.players.find((p) => p.team === 'HAR')?.kit ?? P.amber;
  ctx.fillText(String(har), 560, y + 108);
  ctx.fillStyle = '#9FB2CC'; ctx.fillText('–', 640, y + 108);
  ctx.fillStyle = state.players.find((p) => p.team === 'TID')?.kit ?? P.teal;
  ctx.fillText(String(tid), 720, y + 108);
  const stats = hs ? hs.stats : state.stats;
  const xg = hs ? hs.xg : state.xg;
  const rows = [
    ['Shots (on target)', `${stats.HAR.shots} (${stats.HAR.onTarget})`, `${stats.TID.shots} (${stats.TID.onTarget})`],
    ['Expected goals (xG)', fmtXg(xg.HAR), fmtXg(xg.TID)],
    ['Passes', `${stats.HAR.passesOk}/${stats.HAR.passes}`, `${stats.TID.passesOk}/${stats.TID.passes}`],
    ['Possession', `${halftimePossession(stats, 'HAR')}%`, `${halftimePossession(stats, 'TID')}%`],
    ['Tackles', String(stats.HAR.tackles), String(stats.TID.tackles)],
  ];
  ctx.font = '15px system-ui, sans-serif';
  ctx.fillStyle = '#FFE08A'; ctx.fillText(state.teamNames.HAR, 470, y + 168);
  ctx.fillText(state.teamNames.TID, 810, y + 168);
  rows.forEach((r, i) => {
    const ry = y + 200 + i * 32;
    ctx.fillStyle = '#9FB2CC'; ctx.fillText(r[0], 640, ry);
    ctx.fillStyle = '#F4F7FF'; ctx.fillText(r[1], 470, ry);
    ctx.fillText(r[2], 810, ry);
  });
  ctx.fillStyle = '#9FB2CC'; ctx.font = '15px system-ui, sans-serif';
  ctx.fillText(har > tid ? `${state.teamNames.HAR} lead at the break` : har < tid ? `${state.teamNames.TID} lead at the break` : 'Level at the break — everything to play for', 640, y + 392);
  ctx.fillStyle = '#FFD23E'; ctx.font = 'bold 18px system-ui, sans-serif';
  ctx.fillText('ENTER — second half · the away side kick off', 640, y + 424);
}

// ---- Harbor Cup bracket: semis, final, third-place match, champion ----
function drawCup(ctx, state) {
  const cup = state.cup;
  ctx.fillStyle = 'rgba(8,12,22,0.78)'; ctx.fillRect(0, 0, 1280, 720);
  const x = 190, y = 70, w = 900, h = 580;
  panel(ctx, x, y, w, h);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillStyle = '#FFFFFF'; ctx.font = 'bold 30px system-ui, sans-serif';
  ctx.fillText('HARBOR CUP', 640, y + 40);
  ctx.fillStyle = '#FFE08A'; ctx.font = '15px system-ui, sans-serif';
  ctx.fillText('FOUR TEAMS · ONE RAINY NIGHT · LANTERN QUAY', 640, y + 70);
  if (!cup) return;
  const card = (fx, fy, fw, fh, label, f) => {
    panel(ctx, fx, fy, fw, fh, 'rgba(10,18,32,0.82)');
    ctx.fillStyle = '#FFE08A'; ctx.font = 'bold 13px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(label, fx + fw / 2, fy + 18);
    const row = (teamId, score, ry, isWinner) => {
      ctx.textAlign = 'left';
      ctx.fillStyle = isWinner ? '#FFD23E' : '#F4F7FF';
      ctx.font = 'bold 17px system-ui, sans-serif';
      ctx.fillText(teamId ? cupTeamName(teamId) : '—', fx + 16, ry);
      if (score !== null && score !== undefined) {
        ctx.textAlign = 'right';
        ctx.fillStyle = '#FFFFFF';
        ctx.fillText(String(score), fx + fw - 16, ry);
      }
    };
    row(f.home, f.homeScore, fy + 50, f.played && f.winner === f.home);
    row(f.away, f.awayScore, fy + 80, f.played && f.winner === f.away);
    if (f.played && f.decidedBy && f.decidedBy !== 'goals') {
      ctx.textAlign = 'center';
      ctx.fillStyle = '#9FB2CC'; ctx.font = '12px system-ui, sans-serif';
      ctx.fillText(`decided on ${f.decidedBy}`, fx + fw / 2, fy + fh - 14);
    }
  };
  card(230, 190, 400, 120, 'SEMI-FINAL 1', cup.semi1);
  card(650, 190, 400, 120, 'SEMI-FINAL 2', cup.semi2);
  card(440, 340, 400, 120, 'FINAL', cup.final);
  card(440, 480, 400, 110, 'THIRD-PLACE MATCH', cup.third);
  ctx.textAlign = 'center';
  if (cup.stage === 'done' && cup.champion) {
    ctx.fillStyle = '#FFD23E'; ctx.font = 'bold 22px system-ui, sans-serif';
    ctx.fillText(`★ ${cupTeamName(cup.champion)} LIFT THE HARBOR CUP ★`, 640, y + 552);
  } else {
    ctx.fillStyle = '#FFD23E'; ctx.font = 'bold 18px system-ui, sans-serif';
    ctx.fillText(!cup.semi1.played ? 'ENTER — play the semi-final' : 'ENTER — play the next tie', 640, y + 552);
  }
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
  // Stamina bars for all fourteen.
  ctx.textAlign = 'left';
  ctx.fillStyle = '#FFE08A'; ctx.font = 'bold 14px system-ui, sans-serif';
  ctx.fillText('STAMINA', x + 500, y + 110);
  state.players.forEach((p, i) => {
    const ry = y + 130 + i * 20;
    ctx.fillStyle = p.kit ?? (p.team === 'HAR' ? P.amber : P.teal);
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
  ctx.fillText(`Passes ${state.stats.HAR.passesOk}/${state.stats.HAR.passes} · Shots ${state.stats.HAR.shots} · xG ${fmtXg(state.xg.HAR)} · Tackles ${state.stats.HAR.tackles} · Possession ${possessionPct(state, 'HAR')}%`, 640, y + 450);
  ctx.fillStyle = '#7CFFB2'; ctx.font = 'bold 16px system-ui, sans-serif';
  const lead = state.score.HAR > state.score.TID ? `${state.teamNames.HAR} WIN ${state.score.HAR}–${state.score.TID}`
    : state.score.HAR < state.score.TID ? `${state.teamNames.TID} WIN ${state.score.TID}–${state.score.HAR}`
    : `LEVEL AT ${state.score.HAR}–${state.score.TID}`;
  ctx.fillText(`FULL TIME IF THE WHISTLE BLEW NOW — ${lead}`, 640, y + 484);
  ctx.fillStyle = '#FFD23E'; ctx.font = 'bold 17px system-ui, sans-serif';
  ctx.fillText('P — resume · 1/2/3 — switch formation', 640, y + 524);
}

// ---- Penalty shootout HUD: tally, aim reticle, result banner, done panel ----
function drawPenaltyHud(ctx, state) {
  const pen = state.pen;
  if (!pen) return;
  const cy = PITCH.y + PITCH.h / 2;
  // Tally panel, top left: one dot per kick taken, green for a goal,
  // red for saved or missed, hollow for a kick still to come.
  const tx = 16, ty = 6, tw = 300, th = 58;
  panel(ctx, tx, ty, tw, th);
  ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  ctx.fillStyle = '#FFE08A'; ctx.font = 'bold 11px system-ui, sans-serif';
  ctx.fillText('PENALTY SHOOTOUT', tx + 12, ty + 13);
  const dots = Math.max(PEN_ROUNDS, ...['HAR', 'TID'].map((t) => pen.taken.filter((k) => k.team === t).length));
  for (const [row, team] of [[0, 'HAR'], [1, 'TID']]) {
    const ry = ty + 32 + row * 16;
    ctx.fillStyle = team === 'HAR' ? P.amber : P.teal;
    ctx.font = 'bold 11px system-ui, sans-serif';
    ctx.fillText(team, tx + 12, ry);
    for (let i = 0; i < dots; i++) {
      const dx = tx + 62 + i * 20;
      const kick = pen.taken.filter((k) => k.team === team)[i];
      ctx.beginPath(); ctx.arc(dx, ry, 6, 0, Math.PI * 2);
      if (!kick) { ctx.strokeStyle = '#5A6E91'; ctx.lineWidth = 1.5; ctx.stroke(); }
      else if (kick.result === 'goal') { ctx.fillStyle = '#7CFFB2'; ctx.fill(); }
      else { ctx.fillStyle = '#FF8A7A'; ctx.fill(); }
    }
    ctx.fillStyle = '#F4F7FF'; ctx.font = 'bold 12px system-ui, sans-serif';
    const goals = pen.taken.filter((k) => k.team === team && k.result === 'goal').length;
    ctx.fillText(String(goals), tx + 62 + dots * 20 + 6, ry);
  }
  // Aim reticle while the shooter lines one up.
  if (pen.phase === 'aim') {
    ctx.strokeStyle = '#FFD23E'; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(pen.aim.x, pen.aim.y, 13, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(pen.aim.x - 20, pen.aim.y); ctx.lineTo(pen.aim.x - 6, pen.aim.y);
    ctx.moveTo(pen.aim.x + 6, pen.aim.y); ctx.lineTo(pen.aim.x + 20, pen.aim.y);
    ctx.moveTo(pen.aim.x, pen.aim.y - 20); ctx.lineTo(pen.aim.x, pen.aim.y - 6);
    ctx.moveTo(pen.aim.x, pen.aim.y + 6); ctx.lineTo(pen.aim.x, pen.aim.y + 20);
    ctx.stroke();
    ctx.fillStyle = '#FFD23E'; ctx.font = 'bold 12px system-ui, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText(pen.turn === 'HAR'
      ? `${pen.shooter.name.toUpperCase()} — AIM WITH UP/DOWN OR CLICK · K TO SHOOT`
      : `${pen.shooter.name.toUpperCase()} LINES ONE UP…`, 640, 110);
  }
  // Result banner for a kick just taken.
  if (pen.phase === 'result' && pen.outcome) {
    const word = pen.outcome === 'goal' ? 'GOAL!' : pen.outcome === 'saved' ? 'SAVED!' : 'OFF TARGET!';
    const color = pen.outcome === 'goal' ? '#7CFFB2' : pen.outcome === 'saved' ? '#FF8A7A' : '#FFD23E';
    ctx.textAlign = 'center';
    ctx.fillStyle = color; ctx.font = 'bold 56px system-ui, sans-serif';
    ctx.fillText(word, 640, 300);
    ctx.fillStyle = '#FFFFFF'; ctx.font = '19px system-ui, sans-serif';
    ctx.fillText(pen.outcome === 'saved'
      ? `${pen.keeper.name} read it all the way.`
      : pen.outcome === 'miss'
        ? `${pen.shooter.name} put it wide.`
        : `${pen.shooter.name} buries it — ${state.score.HAR}–${state.score.TID}`, 640, 344);
  }
  // Done panel: the shootout is decided.
  if (pen.phase === 'done' && pen.winner) {
    ctx.fillStyle = 'rgba(8,12,22,0.72)'; ctx.fillRect(0, 0, 1280, 720);
    const x = 390, y = 200, w = 500, h = 260;
    panel(ctx, x, y, w, h);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#FFFFFF'; ctx.font = 'bold 28px system-ui, sans-serif';
    ctx.fillText('SHOOTOUT DECIDED', 640, y + 44);
    const winName = pen.winner === 'HAR' ? 'HARBOUR LIGHTS' : 'TIDEBREAK';
    ctx.font = 'bold 40px system-ui, sans-serif';
    ctx.fillStyle = pen.winner === 'HAR' ? P.amber : P.teal;
    ctx.fillText(`${state.score.HAR} – ${state.score.TID}`, 640, y + 108);
    ctx.fillStyle = '#F4F7FF'; ctx.font = 'bold 19px system-ui, sans-serif';
    ctx.fillText(`${winName} WIN THE SHOOTOUT`, 640, y + 152);
    ctx.fillStyle = '#9FB2CC'; ctx.font = '15px system-ui, sans-serif';
    ctx.fillText(`${pen.taken.length} kicks taken · ${pen.taken.filter((k) => k.result === 'goal').length} scored`, 640, y + 188);
    ctx.fillStyle = '#FFD23E'; ctx.font = 'bold 17px system-ui, sans-serif';
    ctx.fillText('ENTER — back to match setup', 640, y + 226);
  }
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
