// Run: node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import { presetFor } from '../js/rules.js';
import { ftText, ftPending, derive, participation, freeSub, nextStep, subProblem, teamFouls, timeoutsLeft, startCheck, summaryText } from '../js/engine.js';

let n = 0;
const ev = (type, o = {}) => ({ id: 'e' + (++n), t: n, type, ...o });

function makeGame(grade = 6, nHome = 10, nVis = 11) {
  const roster = (pfx, count) => Array.from({ length: count }, (_, i) => ({ id: pfx + i, n: String(i + 1), nm: `${pfx}${i}`, st: 'p', guest: false, starter: i < 5 }));
  return {
    rules: presetFor(grade),
    info: { date: '2026-12-13' },
    teams: { home: { name: 'Hawks', roster: roster('h', nHome) }, vis: { name: 'Foxes', roster: roster('v', nVis) } },
    events: [],
  };
}
const ids = (pfx, arr) => arr.map(i => pfx + i);
function startWith(g, homeIdx = [0, 1, 2, 3, 4], visIdx = [0, 1, 2, 3, 4]) {
  g.events.push(ev('start', { lineups: { home: ids('h', homeIdx), vis: ids('v', visIdx) } }));
}
function seg(g, homeIdx, visIdx) { g.events.push(ev('seg', { lineups: { home: ids('h', homeIdx), vis: ids('v', visIdx) } })); }

test('presets: 10 or fewer need 2, 11 or more need 1 (grade 6)', () => {
  const g = makeGame(6, 10, 11); startWith(g);
  const S = derive(g);
  assert.equal(participation(g, S, 'home').req.min, 2);
  assert.equal(participation(g, S, 'vis').req.min, 1);
});

test('grade 5 needs 3 by Q3 and one in each half; no 3-pointers; 15-point differential', () => {
  const g = makeGame(5, 8, 12); startWith(g);
  assert.equal(g.rules.threePoint, false);
  assert.equal(g.rules.diff, 15);
  const S = derive(g);
  const P = participation(g, S, 'home');
  assert.equal(P.req.min, 3);
  assert.equal(P.req.eachHalf, true);
  assert.equal(participation(g, S, 'vis').req.by, 7);
});

test('scores, quarter scores and team fouls follow the segments', () => {
  const g = makeGame(); startWith(g);
  g.events.push(ev('pts', { side: 'home', pid: 'h0', v: 2 }), ev('pts', { side: 'home', pid: 'h0', v: 3 }), ev('foul', { side: 'vis', pid: 'v1' }));
  seg(g, [5, 6, 7, 8, 9], [5, 6, 7, 8, 9]); // Q1 seg 2
  g.events.push(ev('pts', { side: 'vis', pid: 'v5', v: 1 }));
  seg(g, [0, 1, 2, 3, 4], [0, 1, 2, 3, 4]); // Q2 seg 1
  g.events.push(ev('pts', { side: 'home', pid: 'h1', v: 2 }), ev('foul', { side: 'vis', pid: 'v1' }));
  const S = derive(g);
  assert.equal(S.score.home, 7); assert.equal(S.score.vis, 1);
  assert.deepEqual(S.qScore.home, { 1: 5, 2: 2 });
  assert.equal(S.fouls.vis.v1, 2);
  const tf = teamFouls(g, S, 'vis');
  assert.equal(tf.thisPeriod, 1); assert.equal(tf.thisHalf, 2); assert.equal(tf.half1, 2);
});

test('first-half 3rd-foul replacement: the player who left keeps the credit, the replacement gets none', () => {
  const g = makeGame(); startWith(g);
  g.events.push(ev('sub', { side: 'home', out: ['h4'], in: ['h5'], reason: 'foul3' }));
  const S = derive(g);
  assert.ok(S.credited.home.h4.has(1));
  assert.equal(S.credited.home.h5, undefined);
  assert.ok(S.played.home.h5.has(1));
  assert.deepEqual(S.court.home.sort(), ['h0', 'h1', 'h2', 'h3', 'h5']);
  assert.equal(S.flags.length, 0);
});

test('an injury substitution is flagged for the officials', () => {
  const g = makeGame(); startWith(g);
  g.events.push(ev('sub', { side: 'home', out: ['h2'], in: ['h6'], reason: 'injury' }));
  assert.equal(derive(g).flags.length, 1);
});

test('a credit override from the officials changes the sheet', () => {
  const g = makeGame(); startWith(g);
  g.events.push(ev('sub', { side: 'home', out: ['h2'], in: ['h6'], reason: 'injury' }));
  g.events.push(ev('credit', { side: 'home', pid: 'h6', slot: 1, on: true }), ev('credit', { side: 'home', pid: 'h2', slot: 1, on: false }));
  const S = derive(g);
  assert.ok(S.credited.home.h6.has(1)); assert.ok(!S.credited.home.h2.has(1));
});

test('must-play warning when a player runs out of segments before the end of Q3', () => {
  const g = makeGame(6, 10, 10); startWith(g);
  // h9 sits slots 1–4, so going into slot 5 they need 2 of the 2 remaining (5, 6).
  seg(g, [5, 6, 7, 8, 0], [5, 6, 7, 8, 9]);
  seg(g, [0, 1, 2, 3, 4], [0, 1, 2, 3, 4]);
  seg(g, [5, 6, 7, 8, 1], [5, 6, 7, 8, 9]);
  const S = derive(g);
  const P = participation(g, S, 'home');
  assert.equal(P.players.h9.needs, 2);
  assert.ok(P.mustPlay.includes('h9'));
  assert.equal(P.infeasible, false);
});

test('infeasible when more players must play than fit on the court', () => {
  const g = makeGame(6, 10, 10); startWith(g, [0, 1, 2, 3, 4]);
  for (let s = 2; s <= 5; s++) seg(g, [0, 1, 2, 3, 4], [0, 1, 2, 3, 4]); // h5–h9 never play through slot 5
  const S = derive(g);
  const P = participation(g, S, 'home'); // 5 players need 2 each, 1 slot left
  assert.equal(P.infeasible, true);
  assert.ok(P.failed.length >= 5);
});

test('sit-out rule (grade 6, 7+ players): someone who played every segment must sit the last one', () => {
  const g = makeGame(6, 10, 10); startWith(g);
  for (let s = 2; s <= 7; s++) seg(g, [0, ...(s % 2 ? [1, 2, 3, 4] : [5, 6, 7, 8])], [0, 1, 2, 3, 4]);
  const S = derive(g); // h0 has played slots 1–7
  const P = participation(g, S, 'home');
  assert.ok(P.players.h0.notSat);
  assert.ok(P.mustSit.includes('h0'));
});

test('free substitution unlocks in the 2nd half once everyone has the minimum', () => {
  const g = makeGame(6, 10, 10); startWith(g);
  seg(g, [5, 6, 7, 8, 9], [5, 6, 7, 8, 9]);
  seg(g, [0, 1, 2, 3, 4], [0, 1, 2, 3, 4]);
  seg(g, [5, 6, 7, 8, 9], [5, 6, 7, 8, 9]);
  let S = derive(g);
  assert.equal(freeSub(g, S, 'home'), false, 'not in the first half');
  seg(g, [0, 1, 2, 3, 4], [0, 1, 2, 3, 4]);
  S = derive(g);
  assert.equal(freeSub(g, S, 'home'), true);
});

test('late arrival in the 2nd half needs half the minimum', () => {
  const g = makeGame(6, 10, 10);
  g.teams.home.roster[9].st = 'a';
  startWith(g);
  for (let s = 2; s <= 4; s++) seg(g, [0, 1, 2, 3, 4], [0, 1, 2, 3, 4]);
  seg(g, [0, 1, 2, 3, 4], [0, 1, 2, 3, 4]);
  g.teams.home.roster[9].st = 'p';
  g.events.push(ev('arrive', { side: 'home', pid: 'h9' }));
  const S = derive(g);
  const P = participation(g, S, 'home');
  assert.equal(P.players.h9.lateHalf, 2);
  assert.equal(P.players.h9.needs, 1);
});

test('timeouts: 3 full + 2 × 30, one more full each overtime', () => {
  const g = makeGame(); startWith(g);
  g.events.push(ev('to', { side: 'home', kind: 'F' }), ev('to', { side: 'home', kind: '30' }));
  let S = derive(g);
  assert.deepEqual(timeoutsLeft(g, S, 'home'), { F: 2, '30': 1 });
  for (let s = 2; s <= 9; s++) seg(g, [0, 1, 2, 3, 4], [0, 1, 2, 3, 4]);
  S = derive(g);
  assert.equal(timeoutsLeft(g, S, 'home').F, 3);
});

test('after Q4: tied goes to overtime, grade 5 allows only one', () => {
  const g = makeGame(5); startWith(g);
  for (let s = 2; s <= 8; s++) seg(g, [0, 1, 2, 3, 4], [0, 1, 2, 3, 4]);
  let S = derive(g);
  assert.equal(nextStep(g, S).kind, 'seg');
  assert.equal(nextStep(g, S).overtime, true);
  seg(g, [0, 1, 2, 3, 4], [0, 1, 2, 3, 4]);
  S = derive(g);
  assert.deepEqual(nextStep(g, S), { kind: 'end', tie: true });
  g.events.push(ev('pts', { side: 'home', pid: 'h0', v: 2 }));
  assert.deepEqual(nextStep(g, derive(g)), { kind: 'end', tie: false });
});

test('substitution checks: outs must equal ins', () => {
  const g = makeGame(); startWith(g);
  const S = derive(g);
  assert.equal(subProblem(g, S, 'home', ['h0'], ['h5']), '');
  assert.match(subProblem(g, S, 'home', ['h0', 'h1'], ['h5']), /1 more to come in/);
  assert.match(subProblem(g, S, 'home', ['h5'], ['h6']), /not on the court/);
});

test('start check: duplicate numbers block, wrong starter count blocks, guests warn', () => {
  const g = makeGame(6, 5, 6);
  g.teams.home.roster[1].n = '1';
  g.teams.vis.roster.push({ id: 'vg', n: '44', nm: 'Guest', st: 'p', guest: true, starter: false });
  g.teams.vis.roster.push({ id: 'vg2', n: '45', nm: 'Guest2', st: 'p', guest: true, starter: false });
  const P = startCheck(g);
  assert.ok(P.home.some(x => x.level === 'error' && /share a number/.test(x.msg)));
  assert.ok(P.vis.some(x => x.level === 'warn' && /up to 7/.test(x.msg)));
});

test('summary text names both teams and every player', () => {
  const g = makeGame(); startWith(g);
  g.events.push(ev('pts', { side: 'home', pid: 'h0', v: 2 }));
  const t = summaryText(g, derive(g));
  assert.match(t, /Foxes 0, Hawks 2/);
  assert.match(t, /#1 h0: 2 pts/);
});

test('a shooting foul carries its free throws: made ones score, missed ones count as tries', () => {
  const g = makeGame(); startWith(g);
  g.events.push(ev('foul', { side: 'vis', pid: 'v0', shots: { pid: 'h0', res: [true, false] } }));
  g.events.push(ev('foul', { side: 'vis', pid: 'v1' }));                       // not a shooting foul
  g.events.push(ev('pts', { side: 'home', pid: 'h0', v: 1 }));                 // +1 FT on its own = 1 of 1
  const S = derive(g);
  assert.equal(S.score.home, 2);
  assert.equal(S.score.vis, 0);
  assert.equal(S.fouls.vis.v0, 1);
  assert.equal(S.fouls.vis.v1, 1);
  assert.deepEqual({ made: S.ft.home.h0.made, att: S.ft.home.h0.att }, { made: 2, att: 3 });
  assert.deepEqual(S.ft.home.h0.miss, { 1: 1 });
  assert.equal(ftText(S, 'home', 'h0'), '2/3');
  assert.equal(ftText(S, 'home', 'h1'), '');
  assert.deepEqual(S.pts.home.h0[1], [1, 1]);
  assert.match(summaryText(g, S), /#1 h0: 2 pts \(FT 2\/3\)/);
});

test('three missed free throws score nothing but still count as tries', () => {
  const g = makeGame(); startWith(g);
  g.events.push(ev('foul', { side: 'home', pid: 'h0', shots: { pid: 'v2', res: [false, false, false] } }));
  const S = derive(g);
  assert.equal(S.score.vis, 0);
  assert.equal(ftText(S, 'vis', 'v2'), '0/3');
});

test('free throws can be entered as they happen: unmarked shots count for nothing yet', () => {
  const g = makeGame(); startWith(g);
  const foul = ev('foul', { side: 'vis', pid: 'v0', shots: { pid: null, n: 2, res: [] } });
  g.events.push(foul);
  assert.equal(ftPending(foul), true);
  assert.equal(derive(g).score.home, 0);
  foul.shots.pid = 'h1'; foul.shots.res = [true, null];
  let S = derive(g);
  assert.equal(S.score.home, 1); assert.equal(ftText(S, 'home', 'h1'), '1/1'); assert.equal(ftPending(foul), true);
  foul.shots.res[1] = false;
  S = derive(g);
  assert.equal(ftText(S, 'home', 'h1'), '1/2'); assert.equal(ftPending(foul), false);
  foul.shots.n = 1;                                  // corrected: it was an and-one
  S = derive(g);
  assert.equal(ftText(S, 'home', 'h1'), '1/1'); assert.equal(ftPending(foul), false);
  foul.shots.pid = 'h2';                             // corrected: wrong shooter
  S = derive(g);
  assert.equal(ftText(S, 'home', 'h1'), ''); assert.equal(ftText(S, 'home', 'h2'), '1/1');
});

test('a free throw entered on its own can be a miss', () => {
  const g = makeGame(); startWith(g);
  g.events.push(ev('ft', { side: 'vis', pid: 'v3', made: false }), ev('ft', { side: 'vis', pid: 'v3', made: true }));
  const S = derive(g);
  assert.equal(S.score.vis, 1); assert.equal(ftText(S, 'vis', 'v3'), '1/2');
});
