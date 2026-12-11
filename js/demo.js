// Demo data: two made-up 6th-grade teams, a game in progress (Q2, segment 1), a finished
// game in the season history, and a new game ready for check-in. Used by demo.html
// (index.html?demo keeps it in its own storage, apart from real games).
import { presetFor } from './rules.js';
import { derive } from './engine.js';

const HAWKS = {
  id: 'demo-hawks', name: 'Blue Hawks', grade: 6, gender: 'B', color: '#1d4ed8', coach: 'T. Rivera', uniform: 'White',
  players: [['3', 'Owen K.'], ['5', 'Leo P.'], ['4', 'Ben A.'], ['10', 'Marcus T.'], ['11', 'Eli R.'], ['12', 'Drew F.'], ['14', 'Ryan D.'],
    ['21', 'Jacob S.'], ['23', 'Noah B.'], ['30', 'Caleb W.'], ['00', 'Sam H.']],
};
const FOXES = {
  id: 'demo-foxes', name: 'Red Foxes', grade: 6, gender: 'B', color: '#dc2626', coach: 'M. Okafor', uniform: 'Red',
  players: [['0', 'Aiden M.'], ['2', 'Mateo G.'], ['4', 'Luke H.'], ['13', 'Jack L.'], ['15', 'Wyatt O.'], ['22', 'Levi N.'], ['24', 'Ethan J.'],
    ['32', 'Isaac B.'], ['33', 'Dylan E.'], ['35', 'Henry C.'], ['44', 'Gavin R.'], ['45', 'Mason V.']],
};
const GREEN = {
  id: 'demo-wave', name: 'Green Wave', grade: 6, gender: 'B', color: '#15803d', coach: 'K. Brennan', uniform: 'Green',
  players: [['1', 'Tyler M.'], ['2', 'Sean O.'], ['4', 'Cole D.'], ['10', 'Brady K.'], ['12', 'Nolan P.'], ['20', 'Finn A.'], ['22', 'Max R.'], ['31', 'Luca S.'], ['33', 'Evan T.']],
};

const pid = (team, n) => `${team.id}-${n}`;
const toTeam = t => ({ id: t.id, name: t.name, grade: t.grade, gender: t.gender, color: t.color, coach: t.coach, uniform: t.uniform,
  players: t.players.map(([n, nm]) => ({ id: pid(t, n), n, nm })) });
const toSide = (t, extra = {}) => ({
  teamId: t.id, name: t.name, color: t.color, coach: t.coach, uniform: t.uniform,
  roster: t.players.map(([n, nm]) => ({ id: pid(t, n), n, nm, guest: false, st: 'p', why: '', starter: false, ...(extra[n] || {}) })),
});

// Lineups per slot and points/fouls per quarter for the whole game (synthetic).
const PLAN = {
  home: {
    segs: [null, ['3', '5', '10', '14', '23'], ['4', '11', '21', '30', '00'], ['3', '5', '10', '14', '23'], ['4', '11', '21', '30', '00'],
      ['3', '10', '14', '23', '4'], ['5', '11', '21', '30', '00'], ['3', '10', '14', '23', '21'], ['5', '4', '11', '30', '00']],
    // [slot, number, points]
    pts: [[1, '3', 2], [1, '10', 2], [1, '14', 2], [2, '11', 1], [1, '10', 2], [1, '23', 1], [3, '5', 3], [3, '3', 2], [4, '4', 2], [4, '21', 2], [3, '23', 2],
      [5, '3', 2], [5, '3', 1], [5, '10', 2], [6, '11', 2], [5, '14', 3], [7, '5', 2], [7, '10', 1], [7, '10', 1], [7, '14', 2], [7, '23', 2], [8, '00', 2]],
    fouls: [[1, '3'], [1, '14'], [1, '5'], [3, '5'], [3, '14'], [4, '30'], [5, '10'], [5, '14'], [6, '5'], [6, '21'], [7, '23'], [7, '10'], [8, '4'], [8, '11']],
    tos: [[3, 'F', '2:10'], [7, 'F', '1:40']],
  },
  vis: {
    segs: [null, ['0', '2', '4', '13', '22'], ['15', '24', '32', '33', '35'], ['44', '0', '2', '4', '13'], ['22', '15', '24', '32', '33'],
      ['35', '44', '0', '2', '4'], ['13', '22', '15', '24', '32'], ['33', '35', '44', '0', '2'], ['4', '13', '22', '15', '24']],
    pts: [[1, '0', 2], [1, '2', 3], [2, '35', 2], [2, '32', 2], [3, '0', 2], [3, '4', 2], [4, '35', 2], [4, '22', 2], [5, '2', 2], [5, '35', 2], [6, '15', 1],
      [7, '0', 2], [8, '4', 1], [8, '4', 1], [8, '13', 2], [7, '33', 3]],
    // [slot, number] or [slot, number, shooter's number, [made…]] for a shooting foul
    fouls: [[1, '2'], [2, '35', '11', [false, false]], [3, '22'], [3, '2'], [5, '13'], [6, '15'], [7, '0'], [8, '24'], [8, '33']],
    tos: [[5, '30', '4:45'], [8, 'F', '1:02']],
  },
};

function buildEvents(home, vis, upToSlot, extraAt = {}) {
  let k = 0;
  const id = () => 'd' + (++k);
  const evs = [];
  const team = { home, vis };
  for (let s = 1; s <= upToSlot; s++) {
    evs.push({ id: id(), t: s, type: s === 1 ? 'start' : 'seg', lineups: { home: PLAN.home.segs[s].map(n => pid(home, n)), vis: PLAN.vis.segs[s].map(n => pid(vis, n)) } });
    if (s === 1) evs.push({ id: id(), t: s, type: 'arrow', side: 'vis' });
    for (const side of ['home', 'vis']) {
      for (const [ps, n, v] of PLAN[side].pts) if (ps === s) evs.push({ id: id(), t: s, type: 'pts', side, pid: pid(team[side], n), v });
      for (const [fs, n, sn, res] of PLAN[side].fouls) if (fs === s) evs.push({ id: id(), t: s, type: 'foul', side, pid: pid(team[side], n), ...(sn ? { shots: { pid: pid(team[side === 'home' ? 'vis' : 'home'], sn), res } } : {}) });
      for (const [ts, kind, clock] of PLAN[side].tos) if (ts === s) evs.push({ id: id(), t: s, type: 'to', side, kind, clock });
    }
    if (s === 3 || s === 6) evs.push({ id: id(), t: s, type: 'poss', side: s === 3 ? 'vis' : 'home' });
    if (extraAt[s]) evs.push(...extraAt[s].map(e => ({ id: id(), t: s, ...e })));
  }
  return evs;
}

function makeGame(id, status, hawksHome, upToSlot, info) {
  const home = toSide(HAWKS, { '12': { st: 'n', why: 'Missed practice' } });
  const vis = toSide(FOXES, { '45': { st: 'a' } });
  for (const p of home.roster) p.starter = PLAN.home.segs[1].includes(p.n);
  for (const p of vis.roster) p.starter = PLAN.vis.segs[1].includes(p.n);
  const g = {
    id, v: 1, status, created: Date.now(), demo: true,
    info: { gameNo: '214', location: 'St. Mary Gym', conference: 'West', gender: 'B', time: '10:00', actualStart: '10:04', finished: '', ...info },
    rules: presetFor(6, 'quarter'),
    teams: { home, vis },
    events: [],
    end: { scoreboardOk: null, officialsOnTime: null, ejected: null, injured: null, scorer: 'A. Lee', timer: 'J. Park', refs: ['D. Shah', 'L. Moreno'], issue: '' },
  };
  g.events = upToSlot ? buildEvents(HAWKS, FOXES, upToSlot) : [];
  if (upToSlot) { const S = derive(g); g.summaryScore = { home: S.score.home, vis: S.score.vis }; }
  return g;
}

export function seedDemo(store) {
  store.saveTeams([toTeam(HAWKS), toTeam(FOXES), toTeam(GREEN)]);
  store.saveSettings({ ...store.settings(), scorer: 'A. Lee', timer: 'J. Park', location: 'St. Mary Gym', conference: 'West' });

  const done = makeGame('demo-final', 'final', true, 8, { date: '2026-12-06', gameNo: '198', actualStart: '10:03', finished: '11:01' });
  Object.assign(done.end, { scoreboardOk: true, officialsOnTime: true, ejected: false, injured: false });
  store.saveGame(done);

  // In progress: Q2, segment 1. Leo P. (#5) has just picked up a 3rd foul.
  const live = makeGame('demo-live', 'live', true, 3, { date: '2026-12-13', gameNo: '214' });
  live.events.push({ id: 'dx1', t: 99, type: 'foul', side: 'home', pid: pid(HAWKS, '5') });
  store.saveGame(live);

  // A new game against Green Wave, teams picked, ready for check-in.
  const fresh = {
    id: 'demo-new', v: 1, status: 'setup', created: Date.now(), demo: true,
    info: { date: '2026-12-20', time: '13:00', gameNo: '231', location: 'St. Mary Gym', conference: 'West', gender: 'B', actualStart: '', finished: '' },
    rules: presetFor(6, 'quarter'),
    teams: { home: toSide(GREEN), vis: toSide(HAWKS) },
    events: [],
    end: { scoreboardOk: null, officialsOnTime: null, ejected: null, injured: null, scorer: 'A. Lee', timer: 'J. Park', refs: ['', ''], issue: '' },
  };
  store.saveGame(fresh);
}
