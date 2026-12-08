// The whole match in one object: screen, clock, teams, the free ball,
// crowd mood, particles, stats, and the staging/autotest switches.
import { MATCH_SECONDS, TEAMS, FORMATIONS, createRandom, clamp } from './config.js';

export const SCREENS = {
  TITLE: 'title', SELECT: 'select', PLAY: 'play',
  GOAL: 'goal', HALFTIME: 'halftime', FULLTIME: 'fulltime', TRAINING: 'training', PAUSED: 'paused',
  PENALTY: 'penalty', CUP: 'cup',
};

export function createPlayer(team, spec, x, y) {
  return {
    team: team.id, num: spec.num, name: spec.name, role: spec.role, trait: spec.trait,
    kit: team.kit, kitTrim: team.kitTrim, shorts: team.shorts,
    x, y, vx: 0, vy: 0, speed: 132, stamina: 88, burstCd: 0, sprinting: false,
    controlled: false, hasBall: false, support: 'hold', supportTarget: null,
    dive: 0, diveX: 0, diveY: 0, celebrate: 0, tired: false, run: 0,
  };
}

export function createState(seed) {
  const rand = createRandom(seed);
  const state = {
    seed, rand,
    screen: SCREENS.TITLE,
    prevScreen: SCREENS.TITLE,
    mode: 'quick',
    formationIdx: 0,
    difficultyIdx: 1,
    time: 0, // wall-clock seconds since boot (drives rain, crowd sway)
    clock: MATCH_SECONDS, // countdown seconds left in the match
    score: { HAR: 0, TID: 0 },
    half: 1,
    players: [],
    ball: { x: 0, y: 0, vx: 0, vy: 0, z: 0, vz: 0, spin: 0, trail: [], lastTouch: null, loose: true, kickTimer: 0 },
    possTeam: null,
    controlled: null,
    goalTimer: 0, goalScorer: null, goalTeam: null,
    kickoffTimer: 0,
    pass: null, // {from, to, t, total, lane:[x,y]} live pass, for arrows + trail
    shot: null, // {power, curl} live shot, for speed lines
    setPiece: null, // {kind:'corner'|'free', team, taker, wall, aimX, aimY, timer}
    replayBuf: [], // rolling strip of snapshots for the goal replay
    replay: null, // {frames, i, playing, done} once a goal freezes the strip
    stats: {
      HAR: { passes: 0, passesOk: 0, shots: 0, onTarget: 0, goals: 0, possession: 0, tackles: 0, distance: 0 },
      TID: { passes: 0, passesOk: 0, shots: 0, onTarget: 0, goals: 0, possession: 0, tackles: 0, distance: 0 },
    },
    xg: { HAR: 0, TID: 0 },
    lastShotXg: null, lastShotXgTimer: 0,
    halftimeStats: null,
    cup: null, cupFixture: null, cupOpponent: null,
    teamNames: { HAR: 'HARBOUR LIGHTS', TID: 'TIDEBREAK' },
    assists: {},
    crowd: { energy: 0.25, wave: 0, waveX: 0, cheer: 0 },
    confetti: [],
    rain: [],
    train: { balls: 5, scored: 0, shot: 0, target: null },
    pen: null, // penalty shootout state, created by startPenalty()
    message: '',
    messageTimer: 0,
    muted: false,
    errors: [],
    autotest: null,
    shotName: null,
    freeze: false,
    shotCharge: 0,
    supportTimer: 0,
    goalsBy: {},
    mvp: null,
    lastPasser: null,
  };
  for (let i = 0; i < 90; i++) {
    state.rain.push({ x: rand() * 1280, y: rand() * 720, len: 10 + rand() * 14, sp: 480 + rand() * 260 });
  }
  return state;
}

// Place both teams by the chosen formation; home attacks right, away mirrors.
// The away slot can carry a cup side (Foghorn, Pierhead): it keeps the
// cup side's names and kit but plays in the TID slot, so the score, stats
// and keeper logic never need a third team id.
export function setupTeams(state, formationIdx, awayTeam) {
  const form = FORMATIONS[formationIdx];
  const awaySlot = { ...(awayTeam ?? TEAMS.TID), id: 'TID' };
  state.teamNames = { HAR: TEAMS.HAR.short, TID: awaySlot.short };
  state.players = [];
  for (const team of [TEAMS.HAR, awaySlot]) {
    const dir = team.attackDir;
    team.players.forEach((spec, i) => {
      const [fx, fy] = form.spots[i];
      const px = dir === 1 ? fx : 1 - fx;
      const player = createPlayer(team, spec, 70 + px * 1140, 130 + fy * 520);
      player.homeX = player.x; player.homeY = player.y;
      state.players.push(player);
    });
  }
  state.controlled = state.players.find((p) => p.team === 'HAR' && p.role === 'MF');
  state.controlled.controlled = true;
}

export function homePlayers(state) { return state.players.filter((p) => p.team === 'HAR'); }
export function awayPlayers(state) { return state.players.filter((p) => p.team === 'TID'); }
export function teamOf(state, teamId) { return state.players.filter((p) => p.team === teamId); }
export function keeperOf(state, teamId) { return state.players.find((p) => p.team === teamId && p.role === 'GK'); }
export function ballCarrier(state) { return state.players.find((p) => p.hasBall) ?? null; }

export function resetBallToCentre(state) {
  const b = state.ball;
  b.x = 70 + 570; b.y = 130 + 260; b.vx = 0; b.vy = 0; b.z = 0; b.vz = 0;
  b.trail = []; b.loose = true; b.lastTouch = null;
  state.pass = null; state.shot = null;
}

export function setClock(state, seconds) { state.clock = clamp(seconds, 0, MATCH_SECONDS); }
export function clockText(state) {
  const s = Math.max(0, Math.ceil(state.clock));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}
export function halfText(state) {
  return state.half === 1 ? '1ST HALF' : '2ND HALF';
}
