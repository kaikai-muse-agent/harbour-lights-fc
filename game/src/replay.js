// Goal replays: the last three seconds of play are kept as a rolling strip
// of snapshots — ball, every player, every frame. A goal freezes the strip
// and the celebration hands over to a short replay of the goal itself,
// badged REPLAY in the corner of the live pitch, skippable with any key.
// No fullscreen panel: the replay is the pitch, played back.
import { clamp } from './config.js';

export const REPLAY_FRAMES = 180; // three seconds at 60 fps

// One frame of the match, frozen: the ball and every player as they stood.
export function recordReplayFrame(state) {
  const buf = state.replayBuf;
  buf.push({
    ball: { ...state.ball, trail: state.ball.trail.slice(-6) },
    players: state.players.map((p) => ({ ...p })),
  });
  if (buf.length > REPLAY_FRAMES) buf.shift();
}

// A goal freezes the strip: the replay is the frames up to the goal.
export function snapshotReplay(state) {
  if (!state.replayBuf.length) return null;
  return { frames: state.replayBuf.slice(), i: 0, playing: false, done: false };
}

// Advance the replay one tick. Returns 'done' when the strip has played
// through or the player skips it with any key or click.
export function updateReplay(state, dt, input) {
  const r = state.replay;
  if (!r) return 'done';
  if (input.confirm || input.click || input.passPressed || input.shootReleased || input.switchPlayer) return 'done';
  r.i += dt * 60;
  if (r.i >= r.frames.length) return 'done';
  return 'playing';
}

// The frame the replay is showing now.
export function replayFrame(state) {
  const r = state.replay;
  if (!r) return null;
  return r.frames[clamp(Math.floor(r.i), 0, r.frames.length - 1)];
}
