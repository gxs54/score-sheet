// The game engine. A game is a setup (teams, rosters, rules) plus an append-only list
// of events; everything the screens and the printout show is derived from those events
// by derive(), so Undo and corrections are just "remove an event and derive again".
//
// Pure functions only: no DOM, no storage. Tested by tests/engine.test.mjs.

import { periodOf, halfOf, requirementFor, jerseySort } from './rules.js';

export const SIDES = ['home', 'vis'];
export const other = side => (side === 'home' ? 'vis' : 'home');
export const uid = () => Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-5);

export const playingRoster = team => team.roster.filter(p => p.st === 'p');
export const pById = (team, id) => team.roster.find(p => p.id === id);

export const REASONS = {
  foul3: '3rd foul (1st half)',
  injury: 'Injury',
  dq: 'Disqualified',
  tech: 'Technical / intentional foul',
  other: 'Other — officials decide',
  free: 'Free substitution (2nd half)',
};

const mark = (obj, pid, slot) => { (obj[pid] || (obj[pid] = new Set())).add(slot); };

export const ftText = (S, side, pid) => { const f = S.ft[side][pid]; return f ? `${f.made}/${f.att}` : ''; };

// A shooting foul whose shooter or shots are not all entered yet.
export const ftPending = ev => !!(ev && ev.type === 'foul' && ev.shots && (!ev.shots.pid || (ev.shots.res || []).slice(0, ev.shots.n).filter(x => x === true || x === false).length < ev.shots.n));

export function derive(game) {
  const S = {
    started: false, slot: 0,
    court: { home: [], vis: [] },
    lineups: {},                       // slot -> { home, vis } as the segment began
    credited: { home: {}, vis: {} },   // pid -> Set(slot): marked on the sheet
    played: { home: {}, vis: {} },     // pid -> Set(slot): on the court at any time
    pts: { home: {}, vis: {} },        // pid -> { period: [1|2|3, …] }
    score: { home: 0, vis: 0 },
    qScore: { home: {}, vis: {} },     // period -> points
    fouls: { home: {}, vis: {} },      // pid -> count
    ft: { home: {}, vis: {} },         // pid -> { made, att, miss: { period: count } }
    foulList: { home: [], vis: [] },   // { pid, period, slot }
    tos: { home: [], vis: [] },        // { kind, period, clock }
    arrow: null, poss: [],
    dq: { home: {}, vis: {} },
    late: { home: {}, vis: {} },       // pid -> half they arrived in
    flags: [],                         // mid-segment subs whose credit the officials confirm
    scoring: [],                       // { side, v, total } in order, for the running score
    annotated: [],                     // { ev, slot, period }
  };
  const overrides = [];
  const addPts = (side, pid, v) => {
    const per = periodOf(S.slot);
    const byP = S.pts[side][pid] || (S.pts[side][pid] = {});
    (byP[per] || (byP[per] = [])).push(v);
    S.score[side] += v;
    S.qScore[side][per] = (S.qScore[side][per] || 0) + v;
    S.scoring.push({ side, v, total: S.score[side], pid });
  };
  const addFt = (side, pid, made) => {
    const f = S.ft[side][pid] || (S.ft[side][pid] = { made: 0, att: 0, miss: {} });
    f.att += 1;
    if (made) { f.made += 1; addPts(side, pid, 1); }
    else { const per = periodOf(S.slot); f.miss[per] = (f.miss[per] || 0) + 1; }
  };
  for (const ev of game.events) {
    switch (ev.type) {
      case 'start':
      case 'seg': {
        S.slot += 1; S.started = true;
        S.court = { home: [...ev.lineups.home], vis: [...ev.lineups.vis] };
        S.lineups[S.slot] = { home: [...ev.lineups.home], vis: [...ev.lineups.vis] };
        for (const side of SIDES) for (const pid of ev.lineups[side]) { mark(S.credited[side], pid, S.slot); mark(S.played[side], pid, S.slot); }
        break;
      }
      case 'sub': {
        const c = S.court[ev.side];
        S.court[ev.side] = c.filter(pid => !ev.out.includes(pid)).concat(ev.in);
        for (const pid of ev.in) {
          mark(S.played[ev.side], pid, S.slot);
          // A first-half 3rd-foul replacement is not marked on the sheet (the player who
          // left keeps the segment). With free substitution everyone who plays is marked.
          if (ev.reason === 'free') mark(S.credited[ev.side], pid, S.slot);
        }
        if (ev.reason === 'dq') for (const pid of ev.out) S.dq[ev.side][pid] = true;
        if (!['foul3', 'free'].includes(ev.reason)) S.flags.push({ id: ev.id, side: ev.side, out: ev.out, in: ev.in, slot: S.slot, reason: ev.reason });
        break;
      }
      case 'pts': {
        // +1 is a made free throw entered on its own: it counts as 1 of 1.
        if (ev.v === 1) addFt(ev.side, ev.pid, true); else addPts(ev.side, ev.pid, ev.v);
        break;
      }
      case 'foul': {
        S.fouls[ev.side][ev.pid] = (S.fouls[ev.side][ev.pid] || 0) + 1;
        S.foulList[ev.side].push({ pid: ev.pid, period: periodOf(S.slot), slot: S.slot });
        // A shooting foul (or one in the bonus) carries its free throws: the other team's
        // shooter and, for each shot, whether it went in.
        // Shots not marked yet (null) count for nothing until they are.
        if (ev.shots && ev.shots.pid) for (const made of (ev.shots.res || []).slice(0, ev.shots.n || 3)) if (made === true || made === false) addFt(other(ev.side), ev.shots.pid, made);
        break;
      }
      case 'ft': addFt(ev.side, ev.pid, !!ev.made); break;
      case 'to': S.tos[ev.side].push({ kind: ev.kind, period: periodOf(S.slot), clock: ev.clock || '', id: ev.id }); break;
      case 'arrow': S.arrow = ev.side; break;
      case 'poss': S.poss.push(ev.side); S.arrow = other(ev.side); break;
      case 'arrive': S.late[ev.side][ev.pid] = halfOf(Math.max(S.slot, 1)); break;
      case 'credit': overrides.push(ev); break;
      default: break;
    }
    S.annotated.push({ ev, slot: S.slot, period: periodOf(Math.max(S.slot, 1)) });
  }
  for (const ev of overrides) {
    const set = S.credited[ev.side][ev.pid] || (S.credited[ev.side][ev.pid] = new Set());
    if (ev.on) set.add(ev.slot); else set.delete(ev.slot);
  }
  return S;
}

// ---- counts --------------------------------------------------------------------------
export function teamFouls(game, S, side) {
  const list = S.foulList[side];
  const per = periodOf(Math.max(S.slot, 1)), half = per <= 2 ? 1 : 2;
  const thisPeriod = list.filter(f => f.period === per).length;
  const thisHalf = list.filter(f => (f.period <= 2 ? 1 : 2) === half).length;
  const count = game.rules.bonusPer === 'half' ? thisHalf : thisPeriod;
  return { thisPeriod, thisHalf, count, bonus: count >= game.rules.bonusAt, nextBonus: count === game.rules.bonusAt - 1,
    half1: list.filter(f => f.period <= 2).length, half2: list.filter(f => f.period > 2).length };
}

export function timeoutsLeft(game, S, side) {
  const used = S.tos[side];
  const ots = Math.max(0, S.slot - 8);
  return {
    F: game.rules.timeouts.F + ots * game.rules.timeouts.perOT - used.filter(t => t.kind === 'F').length,
    '30': game.rules.timeouts['30'] - used.filter(t => t.kind === '30').length,
  };
}

export const fouledOut = (game, S, side, pid) => (S.fouls[side][pid] || 0) >= game.rules.foulOut || !!S.dq[side][pid];

export function eligibleBench(game, S, side) {
  const team = game.teams[side];
  return playingRoster(team).filter(p => !S.court[side].includes(p.id) && !fouledOut(game, S, side, p.id)).sort(jerseySort);
}

export function lineupSize(game, S, side) {
  const avail = playingRoster(game.teams[side]).filter(p => !fouledOut(game, S, side, p.id)).length;
  return Math.min(5, avail);
}

const creditsIn = (set, from, to) => { let n = 0; if (set) for (const s of set) if (s >= from && s <= to) n++; return n; };

// ---- participation ---------------------------------------------------------------------
// Credits count through slot `through` (normally the current slot: its lineup is already
// marked). `next` is the first slot still to be decided.
export function participation(game, S, side, through = S.slot) {
  const R = game.rules, team = game.teams[side];
  const players = playingRoster(team);
  const n = players.length;
  const req = requirementFor(R, n);
  const next = through + 1;
  const sitRule = R.sitOut && n >= R.sitOut.minPlayers ? R.sitOut : null;
  const out = { n, req, sitRule, players: {}, mustPlay: [], mustSit: [], failed: [], short: [], remaining: 0, slotsLeft: Math.max(0, req.by - next + 1) };
  for (const p of players) {
    const set = S.credited[side][p.id];
    const lateHalf = S.late[side][p.id] || 0;
    const windows = [];
    windows.push({ count: lateHalf === 2 ? Math.ceil(req.min / 2) : req.min, from: 1, to: req.by, main: true });
    if (req.eachHalf) {
      if (lateHalf !== 2) windows.push({ count: 1, from: 1, to: 4 });
      windows.push({ count: 1, from: 5, to: 8 });
    }
    let needs = 0, must = false, failed = false, metAll = true, mainNeed = 0;
    for (const w of windows) {
      const have = creditsIn(set, w.from, Math.min(w.to, through));
      const remaining = Math.max(0, w.count - have);
      const left = next > w.to ? 0 : w.to - Math.max(next, w.from) + 1;
      if (remaining > 0) metAll = false;
      if (remaining > left) failed = true;
      else if (remaining > 0 && remaining >= left && next >= w.from) must = true;
      needs = Math.max(needs, remaining);
      if (w.main) mainNeed = remaining;
    }
    let notSat = false, mustSit = false, sitFailed = false;
    if (sitRule) {
      const playedSet = S.played[side][p.id];
      for (const [a, b] of sitRule.windows) {
        let sat = false;
        for (let s = a; s <= Math.min(b, through); s++) if (!(playedSet && playedSet.has(s))) { sat = true; break; }
        if (!sat) {
          notSat = true;
          const left = next > b ? 0 : b - Math.max(next, a) + 1;
          if (left <= 0) sitFailed = true; else if (left === 1) mustSit = true;
        }
      }
    }
    const credits = creditsIn(set, 1, 8);
    out.players[p.id] = { credits, needs, mainNeed, must, failed, metAll, notSat, mustSit, sitFailed, lateHalf };
    out.remaining += mainNeed;
    if (must) out.mustPlay.push(p.id);
    if (mustSit) out.mustSit.push(p.id);
    if (failed || sitFailed) out.failed.push(p.id);
    if (needs > 0) out.short.push(p.id);
  }
  const size = lineupSize(game, S, side);
  out.infeasible = out.failed.length > 0 || out.mustPlay.length > size || out.remaining > size * out.slotsLeft;
  out.allMet = players.every(p => out.players[p.id].metAll);
  return out;
}

// Free substitution: 2nd half, once every player on the team has the minimum.
export function freeSub(game, S, side) {
  return S.slot >= 5 && participation(game, S, side).allMet;
}

// ---- next step after the current slot -----------------------------------------------------
export function nextStep(game, S) {
  if (!S.started) return { kind: 'start' };
  if (S.slot < 8) return { kind: 'seg', slot: S.slot + 1 };
  const tied = S.score.home === S.score.vis;
  const otPlayed = S.slot - 8;
  if (tied && otPlayed < game.rules.maxOT) return { kind: 'seg', slot: S.slot + 1, overtime: true };
  return { kind: 'end', tie: tied };
}

// ---- validation ---------------------------------------------------------------------------
export function validateRoster(team) {
  const errors = [], warnings = [];
  const seen = {};
  for (const p of team.roster.filter(r => r.st !== 'a')) {
    const n = String(p.n).trim();
    if (!n) { errors.push({ id: p.id, msg: 'needs a number' }); continue; }
    if (seen[n]) errors.push({ id: p.id, msg: `#${n} is ${seen[n].nm || 'taken'}’s`, dupOf: seen[n].id });
    else seen[n] = p;
  }
  const nums = new Set(team.roster.filter(r => r.st !== 'a').map(p => String(p.n).trim()));
  if (nums.has('0') && nums.has('00')) warnings.push('A team may not have both 0 and 00.');
  return { errors, warnings };
}

export function startCheck(game) {
  const problems = {};
  for (const side of SIDES) {
    const team = game.teams[side], list = [];
    const playing = playingRoster(team);
    const starters = playing.filter(p => p.starter);
    const want = Math.min(5, playing.length);
    const { errors, warnings } = validateRoster(team);
    if (errors.length) list.push({ level: 'error', msg: 'Two players share a number.' });
    if (playing.length < 4) list.push({ level: 'error', msg: 'At least 4 players must start the game.' });
    else if (starters.length !== want) list.push({ level: 'error', msg: `Pick ${want} starters (${starters.length} picked).` });
    const regulars = playing.filter(p => !p.guest).length, guests = playing.filter(p => p.guest);
    if (guests.length) {
      const allowed = Math.max(0, 7 - regulars);
      if (guests.length > allowed) list.push({ level: 'warn', msg: `Guests may only bring the team up to 7 players (${regulars} regulars → ${allowed} guest${allowed === 1 ? '' : 's'}).` });
      const mayStart = Math.max(0, 5 - regulars), guestStarters = guests.filter(p => p.starter).length;
      if (guestStarters > mayStart) list.push({ level: 'warn', msg: 'A guest who is the 6th or 7th player cannot start the first segment.' });
    }
    for (const w of warnings) list.push({ level: 'warn', msg: w });
    problems[side] = list;
  }
  return problems;
}

// Checks a substitution before it is recorded. Returns '' when it is fine.
export function subProblem(game, S, side, outs, ins) {
  const bench = eligibleBench(game, S, side).map(p => p.id);
  if (outs.some(pid => !S.court[side].includes(pid))) return 'Someone picked to go out is not on the court.';
  if (ins.some(pid => !bench.includes(pid))) return 'Someone picked to come in cannot play.';
  if (outs.length === ins.length) return '';
  // Allowed to go short-handed only when nobody is left to come in.
  if (outs.length > ins.length && ins.length === bench.length) return '';
  return outs.length > ins.length ? `Pick ${outs.length - ins.length} more to come in.` : `Pick ${ins.length - outs.length} more to go out.`;
}

// ---- text summary ---------------------------------------------------------------------------
export function summaryText(game, S) {
  const { home, vis } = game.teams;
  const pers = Object.keys({ ...S.qScore.home, ...S.qScore.vis }).map(Number).sort((a, b) => a - b);
  const maxReg = 4;
  const cols = [1, 2, 3, 4]; if (pers.some(p => p > maxReg)) cols.push(5);
  const qs = side => cols.map(c => (c < 5 ? S.qScore[side][c] || 0 : pers.filter(p => p >= 5).reduce((a, p) => a + (S.qScore[side][p] || 0), 0)));
  const lines = [];
  lines.push(`${vis.name} ${S.score.vis}, ${home.name} ${S.score.home}`);
  lines.push(`${game.info.date}${game.info.gameNo ? ' · Game ' + game.info.gameNo : ''}${game.info.location ? ' · ' + game.info.location : ''} · ${game.rules.label}`);
  lines.push('');
  lines.push(`By quarter (${cols.map(c => (c < 5 ? 'Q' + c : 'OT')).join(' / ')}):`);
  lines.push(`  ${vis.name}: ${qs('vis').join(' / ')}`);
  lines.push(`  ${home.name}: ${qs('home').join(' / ')}`);
  for (const side of ['vis', 'home']) {
    const team = game.teams[side];
    lines.push('');
    lines.push(`${team.name} — # name: pts (free throws made/tried), fouls, segments`);
    for (const p of playingRoster(team).slice().sort(jerseySort)) {
      const pts = Object.values(S.pts[side][p.id] || {}).flat().reduce((a, b) => a + b, 0);
      const segs = creditsIn(S.credited[side][p.id], 1, 8);
      const ft = S.ft[side][p.id];
      lines.push(`  #${p.n} ${p.nm}${p.guest ? ' (guest)' : ''}: ${pts} pts${ft ? ` (FT ${ft.made}/${ft.att})` : ''}, ${S.fouls[side][p.id] || 0} fouls, ${segs} seg`);
    }
  }
  return lines.join('\n');
}
