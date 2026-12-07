// Passing: ground through-balls, chips over the press, and one-touch layoffs.
// A pass travels — it has a lane, a lead, and a chance to be cut out.
import { clamp, dist, angleTo } from './config.js';
import { teamOf } from './state.js';
import { switchControl } from './players.js';
import { kickBall } from './physics.js';

// Pick the best receiver: open, ahead of the ball, in the direction faced.
export function bestReceiver(state, passer, faceAngle) {
  const mates = teamOf(state, passer.team).filter((p) => p !== passer && p.role !== 'GK');
  let best = null, bestScore = -1e9;
  for (const m of mates) {
    const d = dist(passer.x, passer.y, m.x, m.y);
    if (d < 30 || d > 520) continue;
    const a = angleTo(passer.x, passer.y, m.x, m.y);
    let da = Math.abs(a - faceAngle);
    if (da > Math.PI) da = Math.PI * 2 - da;
    // Openness: how far is the nearest opponent from the receiver?
    let oppD = 1e9;
    for (const o of state.players) {
      if (o.team === passer.team) continue;
      oppD = Math.min(oppD, dist(o.x, o.y, m.x, m.y));
    }
    const forward = passer.team === 'HAR' ? (m.x - passer.x) : (passer.x - m.x);
    const score = -d * 0.4 - da * 60 + Math.min(oppD, 160) * 0.9 + Math.max(0, forward) * 0.25;
    if (score > bestScore) { bestScore = score; best = m; }
  }
  return best;
}

export function executePass(state, passer, opts = {}) {
  const face = opts.angle ?? (passer.team === 'HAR' ? 0 : Math.PI);
  const receiver = opts.receiver ?? bestReceiver(state, passer, face);
  if (!receiver) return null;
  const d = dist(passer.x, passer.y, receiver.x, receiver.y);
  // Lead the receiver: the ball meets them where they are running to.
  const lead = 0.35;
  const tx = receiver.x + receiver.vx * lead;
  const ty = receiver.y + receiver.vy * lead;
  const a = angleTo(passer.x, passer.y, tx, ty);
  const speed = clamp(300 + d * 1.15, 340, 780);
  // Pass error: longer passes and heavy pressure miss more.
  const diff = state.difficulty;
  const err = (state.rand() - 0.5) * 2 * (0.10 + d / 1400) * (diff ? diff.passErr * 4 : 1);
  const finalAngle = a + err;
  passer.hasBall = false;
  state.ball.loose = true;
  state.ball.lastTouch = passer;
  state.lastPasser = passer;
  state.stats[passer.team].passes++;
  state.pass = {
    from: passer, to: receiver, t: 0,
    total: d / speed, lane: [passer.x, passer.y, tx, ty],
    targetX: tx, targetY: ty,
  };
  kickBall(state, passer.x, passer.y, finalAngle, speed, opts.chip ? 130 : 0);
  state.audio?.pass();
  return receiver;
}

// A pass in flight can be cut out by an opponent stepping into its lane.
export function checkInterception(state) {
  const pass = state.pass;
  if (!pass) return;
  const b = state.ball;
  for (const o of state.players) {
    if (o.team === pass.from.team || o.role === 'GK') continue;
    const d = dist(o.x, o.y, b.x, b.y);
    if (d < 20 && Math.hypot(b.vx, b.vy) < 520) {
      o.hasBall = true;
      b.loose = false; b.vx = 0; b.vy = 0;
      b.lastTouch = o;
      state.possTeam = o.team;
      state.pass = null;
      state.stats[o.team].tackles++;
      state.message = `${o.name} cuts out the pass!`;
      state.messageTimer = 1.4;
      return;
    }
  }
  // The intended receiver traps it when it arrives; control jumps to them.
  const r = pass.to;
  if (dist(r.x, r.y, b.x, b.y) < 26 && Math.hypot(b.vx, b.vy) < 560) {
    r.hasBall = true;
    b.loose = false; b.vx = 0; b.vy = 0;
    b.lastTouch = r;
    state.possTeam = r.team;
    state.stats[r.team].passesOk++;
    if (r.team === 'HAR') switchControl(state, r);
    state.pass = null;
  }
}

// The pass arrow + receiver ring + support-run dashes (drawn by render).
export function passLane(state) {
  return state.pass ? state.pass.lane : null;
}
