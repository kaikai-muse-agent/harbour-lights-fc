// Harbor Cup: a four-team knockout at Lantern Quay — semi-finals, a final,
// and a third-place match for the semi-final loser. Harbour Lights play
// their ties for real; the other semi-final is settled by a seeded
// simulation, and a level cup tie is decided on xG, then shots on target,
// then the lot — a cup tie always has a winner.
import { TEAMS } from './config.js';

export const CUP_TEAMS = {
  FOG: {
    id: 'FOG', name: 'FOGHORN ATHLETIC', short: 'FOGHORN',
    kit: '#8B7CFF', kitTrim: '#E6E1FF', shorts: '#241B4D', socks: '#8B7CFF',
    fan: '#8B7CFF', attackDir: -1,
    players: [
      { num: 1, name: 'Hale Mercer', role: 'GK', trait: 'Shot-stopper' },
      { num: 4, name: 'Dunstan Cole', role: 'DF', trait: 'Interceptor' },
      { num: 3, name: 'Mira Solace', role: 'DF', trait: 'Long passer' },
      { num: 6, name: 'Pell Rook', role: 'MF', trait: 'Box-to-box runner' },
      { num: 8, name: 'Sable Fen', role: 'MF', trait: 'Playmaker' },
      { num: 10, name: 'Tobin Ashford', role: 'FW', trait: 'Poacher' },
      { num: 9, name: 'Willa Hart', role: 'FW', trait: 'Long-range finisher' },
    ],
  },
  PIE: {
    id: 'PIE', name: 'PIERHEAD UNITED', short: 'PIERHEAD',
    kit: '#E4572E', kitTrim: '#FFE3D6', shorts: '#2A1410', socks: '#E4572E',
    fan: '#E4572E', attackDir: -1,
    players: [
      { num: 1, name: 'Ned Calloway', role: 'GK', trait: 'Shot-stopper' },
      { num: 2, name: 'Gus Tremaine', role: 'DF', trait: 'Tackler' },
      { num: 5, name: 'Liv Marsh', role: 'DF', trait: 'Aerial threat' },
      { num: 7, name: 'Rory Venn', role: 'MF', trait: 'Through-ball specialist' },
      { num: 10, name: 'Sana Oduya', role: 'MF', trait: 'Engine room' },
      { num: 9, name: 'Ezra Gull', role: 'FW', trait: 'Pace' },
      { num: 11, name: 'Pip Harrow', role: 'FW', trait: 'Poacher' },
    ],
  },
};

export function cupTeamById(id) {
  if (id === 'HAR' || id === 'TID') return TEAMS[id];
  return CUP_TEAMS[id];
}

export function cupTeamName(id) {
  return cupTeamById(id).name;
}

function freshFixture(home, away) {
  return { home, away, homeScore: null, awayScore: null, played: false, winner: null, decidedBy: null };
}

export function startCup(state) {
  state.mode = 'cup';
  state.cup = {
    stage: 'bracket',
    semi1: freshFixture('HAR', 'FOG'),
    semi2: freshFixture('TID', 'PIE'),
    final: freshFixture(null, null),
    third: freshFixture(null, null),
    champion: null,
  };
  state.cupFixture = null;
  state.cupOpponent = null;
  state.screen = 'cup';
}

// A simulated tie: 0–3 goals a side, weighted to the middle, never level —
// a golden goal settles a draw so the bracket always moves on.
export function simCupMatch(state, homeId, awayId) {
  const r = state.rand;
  const goals = () => {
    const x = r();
    return x < 0.28 ? 0 : x < 0.62 ? 1 : x < 0.88 ? 2 : 3;
  };
  let h = goals(), a = goals();
  if (h === a) { if (r() < 0.5) h++; else a++; }
  return { homeScore: h, awayScore: a, winner: h > a ? homeId : awayId, decidedBy: 'goals' };
}

function applySim(state, fixture, result) {
  fixture.homeScore = result.homeScore;
  fixture.awayScore = result.awayScore;
  fixture.played = true;
  fixture.winner = result.winner;
  fixture.decidedBy = result.decidedBy;
}

// After both semis are known, the final is the winners and the third-place
// match is the losers.
function buildKnockout(state) {
  const cup = state.cup;
  if (!cup.semi1.played || !cup.semi2.played) return;
  const loser = (f) => (f.winner === f.home ? f.away : f.home);
  cup.final = freshFixture(cup.semi1.winner, cup.semi2.winner);
  cup.third = freshFixture(loser(cup.semi1), loser(cup.semi2));
}

// The next tie Harbour Lights play: their semi, then the final if they won
// it, else the third-place match. The other semi is simulated on the way.
export function nextCupFixture(state) {
  const cup = state.cup;
  if (!cup) return null;
  if (!cup.semi1.played) return { kind: 'semi1', fixture: cup.semi1 };
  if (!cup.semi2.played) {
    applySim(state, cup.semi2, simCupMatch(state, cup.semi2.home, cup.semi2.away));
    buildKnockout(state);
  }
  if (cup.semi1.winner === 'HAR' && !cup.final.played) return { kind: 'final', fixture: cup.final };
  if (cup.semi1.winner !== 'HAR' && !cup.third.played) return { kind: 'third', fixture: cup.third };
  return null;
}

// A level cup tie is decided on xG, then shots on target, then the lot.
export function decideCupTie(state, fixture) {
  const harScore = state.score.HAR, oppScore = state.score.TID;
  if (harScore !== oppScore) return harScore > oppScore ? 'HAR' : fixture.away === 'HAR' ? fixture.home : fixture.away;
  const harXg = state.xg.HAR, oppXg = state.xg.TID;
  const harSide = fixture.home === 'HAR' ? 'home' : 'away';
  const oppSide = harSide === 'home' ? 'away' : 'home';
  if (Math.abs(harXg - oppXg) > 0.005) {
    return harXg > oppXg ? 'HAR' : (oppSide === 'home' ? fixture.home : fixture.away);
  }
  const harOn = state.stats.HAR.onTarget, oppOn = state.stats.TID.onTarget;
  if (harOn !== oppOn) return harOn > oppOn ? 'HAR' : (oppSide === 'home' ? fixture.home : fixture.away);
  return state.rand() < 0.5 ? 'HAR' : (oppSide === 'home' ? fixture.home : fixture.away);
}

export function recordCupResult(state) {
  const cup = state.cup;
  const entry = state.cupFixture;
  if (!cup || !entry) return;
  const fixture = entry.fixture;
  const harIsHome = fixture.home === 'HAR';
  fixture.homeScore = harIsHome ? state.score.HAR : state.score.TID;
  fixture.awayScore = harIsHome ? state.score.TID : state.score.HAR;
  fixture.played = true;
  const winner = decideCupTie(state, fixture);
  fixture.winner = winner;
  fixture.decidedBy = state.score.HAR === state.score.TID
    ? (Math.abs(state.xg.HAR - state.xg.TID) > 0.005 ? 'xG' : 'shots')
    : 'goals';
  state.cupFixture = null;
  if (entry.kind === 'semi1') {
    if (!cup.semi2.played) {
      applySim(state, cup.semi2, simCupMatch(state, cup.semi2.home, cup.semi2.away));
    }
    buildKnockout(state);
  } else if (entry.kind === 'final') {
    cup.champion = winner;
    cup.stage = 'done';
  } else if (entry.kind === 'third') {
    cup.stage = 'done';
  }
  state.screen = 'cup';
}
