// Harbour Lights FC vs Tidebreak Rovers — constants, teams, formations, modes.
// A rainy-night 7v7 arcade football game: two 60-second halves, free-physics
// ball, passing / pressing / shooting / stamina, support runs, live xG, and
// the four-team Harbor Cup. Cup sides live in cup.js.
export const W = 1280, H = 720;
// Pitch on screen: x 70..1210, y 130..650. Goals sit on the short ends.
export const PITCH = { x: 70, y: 130, w: 1140, h: 520 };
export const GOAL_HALF = 70; // goal-mouth half height, pitch-local
export const MATCH_SECONDS = 120; // two halves of HALF_SECONDS
export const HALF_SECONDS = 60;
export const BALL_R = 7;
export const PLAYER_R = 13;

// Deterministic RNG (mulberry32) so staged shots and the autotest repeat.
export function createRandom(seed) {
  let a = seed >>> 0;
  return function random() {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const dist = (ax, ay, bx, by) => Math.hypot(ax - bx, ay - by);
export const angleTo = (ax, ay, bx, by) => Math.atan2(by - ay, bx - ax);

export const TEAMS = {
  HAR: {
    id: 'HAR', name: 'HARBOUR LIGHTS FC', short: 'HARBOUR LIGHTS',
    kit: '#F2A007', kitTrim: '#FFF3D6', shorts: '#1B2A4A', socks: '#F2A007',
    fan: '#F2A007', attackDir: 1,
    players: [
      { num: 1, name: 'Moss Kade', role: 'GK', trait: 'Shot-stopper' },
      { num: 4, name: 'Rook Halloway', role: 'DF', trait: 'Interceptor' },
      { num: 3, name: 'Ivy Sloane', role: 'DF', trait: 'Long passer' },
      { num: 6, name: 'Wren Alder', role: 'MF', trait: 'Box-to-box runner' },
      { num: 8, name: 'Finn Marlowe', role: 'MF', trait: 'Playmaker' },
      { num: 10, name: 'Kai Bramble', role: 'FW', trait: 'Poacher' },
      { num: 9, name: 'Ash Corvin', role: 'FW', trait: 'Long-range finisher' },
    ],
  },
  TID: {
    id: 'TID', name: 'TIDEBREAK ROVERS', short: 'TIDEBREAK',
    kit: '#12B5A5', kitTrim: '#D8FFF8', shorts: '#0E2A33', socks: '#12B5A5',
    fan: '#12B5A5', attackDir: -1,
    players: [
      { num: 1, name: 'Bram Tidewell', role: 'GK', trait: 'Shot-stopper' },
      { num: 5, name: 'Nia Kestrel', role: 'DF', trait: 'Tackler' },
      { num: 2, name: 'Cole Barrow', role: 'DF', trait: 'Aerial threat' },
      { num: 4, name: 'Tamsin Vale', role: 'DF', trait: 'Ball-winner' },
      { num: 6, name: 'Orin Slade', role: 'MF', trait: 'Engine room' },
      { num: 7, name: 'Juno Pike', role: 'MF', trait: 'Through-ball specialist' },
      { num: 11, name: 'Skye Fenwick', role: 'FW', trait: 'Pace' },
    ],
  },
};

export const FORMATIONS = [
  { id: 'attack', name: '2-3-1 ATTACK', blurb: 'Two at the back, a midfield three, one finisher up top.',
    spots: [[0.05, 0.50], [0.22, 0.26], [0.22, 0.74], [0.44, 0.24], [0.44, 0.50], [0.44, 0.76], [0.70, 0.50]] },
  { id: 'balance', name: '3-2-1 BALANCE', blurb: 'A back three, a midfield pair, one striker to feed.',
    spots: [[0.05, 0.50], [0.20, 0.24], [0.20, 0.50], [0.20, 0.76], [0.46, 0.32], [0.46, 0.68], [0.70, 0.50]] },
  { id: 'press', name: '2-2-2 PRESS', blurb: 'Two strikers high, hunt the ball in pairs.',
    spots: [[0.05, 0.50], [0.20, 0.30], [0.20, 0.70], [0.44, 0.30], [0.44, 0.70], [0.68, 0.30], [0.68, 0.70]] },
];

export const MODES = [
  { id: 'quick', name: 'QUICK MATCH', blurb: 'Two halves, Harbour Lights vs Tidebreak, first to the whistle.' },
  { id: 'training', name: 'TRAINING', blurb: 'Shooting practice at Lantern Quay — five balls, moving keeper.' },
  { id: 'penalty', name: 'PENALTY SHOOTOUT', blurb: 'Five rounds each at Lantern Quay — level after five means sudden death.' },
  { id: 'cup', name: 'HARBOR CUP', blurb: 'Four teams, one rainy night — win the semi, then lift the cup in the final.' },
];

export const DIFFICULTIES = [
  { id: 'rookie', name: 'ROOKIE', aiReact: 0.55, passErr: 0.30, keeperSave: 0.35, blurb: 'Slow to press, kind in goal.' },
  { id: 'pro', name: 'PRO', aiReact: 0.8, passErr: 0.16, keeperSave: 0.55, blurb: 'Presses in pairs, reads the shot.' },
  { id: 'legend', name: 'LEGEND', aiReact: 1.0, passErr: 0.08, keeperSave: 0.72, blurb: 'Relentless press, cat in goal.' },
];

// Stamina tiers: >60 fresh, 30..60 tired, <30 exhausted.
export const STAMINA_TIERS = [
  { min: 60, label: 'FRESH', speed: 1.0, shot: 1.0 },
  { min: 30, label: 'TIRED', speed: 0.85, shot: 0.9 },
  { min: 0, label: 'SPENT', speed: 0.68, shot: 0.75 },
];
export function staminaTier(s) {
  return STAMINA_TIERS.find((t) => s >= t.min) ?? STAMINA_TIERS[2];
}
