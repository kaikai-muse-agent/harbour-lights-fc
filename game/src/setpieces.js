// Set pieces: corners and free kicks, taken from the run of play — no menus,
// no popups, no new screens. A corner is awarded when the ball crosses the
// dead-ball line outside the mouth off a defender; a free kick follows a
// mistimed tackle from behind. The taker aims with up/down or a click, J
// plays it short, K takes it — a lofted cross into the box, or a shot at
// the corner the taker picked. The other side takes theirs by themselves
// after a beat. The clock keeps running: a set piece is live play.
import { PITCH, GOAL_HALF, clamp, angleTo, dist } from './config.js';
import { keeperOf, teamOf } from './state.js';
import { switchControl } from './players.js';
import { kickBall } from './physics.js';
import { executePass } from './passing.js';
import { shootBall } from './shooting.js';

function nearestOutfield(state, teamId, x, y) {
  let best = null, bd = 1e9;
  for (const p of teamOf(state, teamId)) {
    if (p.role === 'GK') continue;
    const d = dist(p.x, p.y, x, y);
    if (d < bd) { bd = d; best = p; }
  }
  return best;
}

function placeBallWith(state, taker, x, y) {
  state.players.forEach((p) => { p.hasBall = false; });
  taker.hasBall = true;
  const b = state.ball;
  b.x = x; b.y = y; b.vx = 0; b.vy = 0; b.z = 0; b.vz = 0;
  b.loose = false; b.lastTouch = taker; b.trail = [];
  state.pass = null; state.shot = null;
  state.possTeam = taker.team;
  if (taker.team === 'HAR') switchControl(state, taker);
}

// A corner at the end the ball went out of: three runners into the box,
// two markers picking them up, the keeper holding the line.
export function awardCorner(state, teamId) {
  const atk = teamId === 'HAR' ? 1 : -1;
  const goalX = atk === 1 ? PITCH.x + PITCH.w : PITCH.x;
  const cy = PITCH.y + PITCH.h / 2;
  const top = state.ball.y < cy;
  const cx = goalX - atk * 14;
  const cyy = top ? PITCH.y + 14 : PITCH.y + PITCH.h - 14;
  const taker = nearestOutfield(state, teamId, cx, cyy);
  if (!taker) return;
  taker.x = cx - atk * 34; taker.y = cyy + (top ? 26 : -26);
  taker.vx = 0; taker.vy = 0;
  const mates = teamOf(state, teamId).filter((p) => p !== taker && p.role !== 'GK');
  const spots = [
    { x: goalX - atk * 95, y: top ? cy - 46 : cy + 46 },
    { x: goalX - atk * 150, y: cy },
    { x: goalX - atk * 95, y: top ? cy + 46 : cy - 46 },
  ];
  mates.slice(0, 3).forEach((m, i) => {
    m.x = spots[i].x; m.y = spots[i].y; m.vx = 0; m.vy = 0;
  });
  const foes = teamOf(state, teamId === 'HAR' ? 'TID' : 'HAR').filter((p) => p.role !== 'GK');
  foes.slice(0, 2).forEach((f, i) => {
    f.x = spots[i].x - atk * 26; f.y = spots[i].y; f.vx = 0; f.vy = 0;
  });
  const keeper = keeperOf(state, teamId === 'HAR' ? 'TID' : 'HAR');
  if (keeper) { keeper.x = goalX - atk * 18; keeper.y = cy; keeper.vx = 0; keeper.vy = 0; }
  placeBallWith(state, taker, cx, cyy);
  state.setPiece = {
    kind: 'corner', team: teamId, taker, wall: [],
    aimX: goalX - atk * 150, aimY: cy, timer: 0,
  };
  state.message = `CORNER — ${state.teamNames[teamId]}`;
  state.messageTimer = 1.6;
  state.audio?.whistle(false);
}

// A free kick from the spot of the foul: the kicker a step behind the ball,
// a wall of three between the ball and the goal.
export function awardFreeKick(state, teamId, x, y, fouled) {
  const atk = teamId === 'HAR' ? 1 : -1;
  const goalX = atk === 1 ? PITCH.x + PITCH.w : PITCH.x;
  const cy = PITCH.y + PITCH.h / 2;
  const bx = clamp(x, PITCH.x + 60, PITCH.x + PITCH.w - 60);
  const by = clamp(y, PITCH.y + 40, PITCH.y + PITCH.h - 40);
  const kicker = (fouled && fouled.team === teamId && fouled.role !== 'GK')
    ? fouled
    : nearestOutfield(state, teamId, bx, by);
  if (!kicker) return;
  kicker.x = bx - atk * 30; kicker.y = by; kicker.vx = 0; kicker.vy = 0;
  const a = angleTo(bx, by, goalX, cy);
  const wall = [];
  const foes = teamOf(state, teamId === 'HAR' ? 'TID' : 'HAR').filter((p) => p.role !== 'GK');
  foes.slice(0, 3).forEach((f, i) => {
    const wx = bx + Math.cos(a) * 110;
    const wy = by + Math.sin(a) * 110 + (i - 1) * 26;
    f.x = clamp(wx, PITCH.x + 20, PITCH.x + PITCH.w - 20);
    f.y = clamp(wy, PITCH.y + 20, PITCH.y + PITCH.h - 20);
    f.vx = 0; f.vy = 0;
    wall.push(f);
  });
  placeBallWith(state, kicker, bx, by);
  state.setPiece = {
    kind: 'free', team: teamId, taker: kicker, wall,
    aimX: goalX - atk * 6, aimY: cy + (by > cy ? -40 : 40), timer: 0,
  };
  state.message = `FREE KICK — ${state.teamNames[teamId]}`;
  state.messageTimer = 1.6;
  state.audio?.whistle(false);
}

// Aim the set piece, then take it. Returns 'taken' once the ball is away.
export function updateSetPiece(state, dt, input) {
  const sp = state.setPiece;
  if (!sp) return null;
  sp.timer += dt;
  const atk = sp.team === 'HAR' ? 1 : -1;
  const goalX = atk === 1 ? PITCH.x + PITCH.w : PITCH.x;
  const cy = PITCH.y + PITCH.h / 2;
  const aimLo = sp.kind === 'free' ? cy - GOAL_HALF + 8 : cy - 110;
  const aimHi = sp.kind === 'free' ? cy + GOAL_HALF - 8 : cy + 110;
  const isAI = sp.team !== 'HAR';
  if (!isAI && input.click) {
    sp.aimY = clamp(input.click.y, aimLo, aimHi);
    sp.aimX = sp.kind === 'free' ? goalX - atk * 6 : goalX - atk * 130;
  } else if (!isAI && input.moveY) {
    sp.aimY = clamp(sp.aimY + input.moveY * 260 * dt, aimLo, aimHi);
  }
  if (isAI && sp.timer > 1.2) {
    takeSetPiece(state, sp.kind === 'corner' ? 'cross' : 'shoot');
    return 'taken';
  }
  if (!isAI && input.shootReleased) {
    takeSetPiece(state, sp.kind === 'corner' ? 'cross' : 'shoot');
    return 'taken';
  }
  if (!isAI && input.passPressed) {
    takeSetPiece(state, 'pass');
    return 'taken';
  }
  return null;
}

function takeSetPiece(state, how) {
  const sp = state.setPiece;
  const taker = sp.taker;
  state.setPiece = null;
  if (how === 'pass') {
    executePass(state, taker, {});
    state.message = `${taker.name} takes it short.`;
  } else if (sp.kind === 'corner') {
    // A lofted cross into the box, aimed where the taker pointed it. The
    // taker lets go of the ball first — kickBall only gives it velocity,
    // so a carrier left holding it would drag it back to his feet.
    const a = angleTo(taker.x, taker.y, sp.aimX, sp.aimY);
    taker.hasBall = false;
    state.ball.lastTouch = taker;
    state.lastPasser = taker;
    kickBall(state, taker.x, taker.y, a, 520, 150);
    state.audio?.pass();
    state.message = `${taker.name} swings in the corner!`;
  } else {
    shootBall(state, taker, 0.85, { aimY: sp.aimY });
    state.message = `${taker.name} takes the free kick!`;
  }
  state.messageTimer = 1.4;
}
