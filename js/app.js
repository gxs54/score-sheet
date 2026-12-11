// App shell: routing, the home screen, saved teams and settings.
import { store, askPersistent, DEMO } from './store.js';
import { seedDemo } from './demo.js';
import { esc, bind, toast, modal, confirmBox, fmtDate, todayIso, COLORS, shareFile, $ } from './ui.js';
import { uid } from './engine.js';
import { presetFor, jerseySort, LEGAL_NUMBERS } from './rules.js';
import { renderSetup, renderCheck } from './screens/setup.js';
import { renderLive } from './screens/live.js';
import { renderEnd } from './screens/end.js';
import { renderPrint } from './print.js';

export const VERSION = '1.2.2';
const app = document.getElementById('app');

export function go(hash) { if (location.hash === hash) route(); else location.hash = hash; }

function screen() {
  app.innerHTML = '';
  const el = document.createElement('div'); el.className = 'scr';
  app.appendChild(el); return el;
}

function route() {
  document.querySelectorAll('.overlay').forEach(o => o.remove());
  const h = location.hash || '#/';
  let m;
  if (h === '#/' || h === '#') return renderHome(screen());
  if (h === '#/teams') return renderTeams(screen());
  if ((m = h.match(/^#\/team\/([^/]+)$/))) return renderTeam(screen(), m[1]);
  if (h === '#/settings') return renderSettings(screen());
  if ((m = h.match(/^#\/game\/([^/]+)\/(setup|check|live|end|print)$/))) {
    const game = store.game(m[1]);
    if (!game) return go('#/');
    const el = screen();
    const view = m[2];
    if (view === 'setup') return renderSetup(el, game, go);
    if (view === 'check') return renderCheck(el, game, go);
    if (view === 'live') return renderLive(el, game, go);
    if (view === 'end') return renderEnd(el, game, go);
    if (view === 'print') return renderPrint(el, game, go);
  }
  go('#/');
}

// ---------------------------------------------------------------- home
function renderHome(el) {
  const idx = store.gameIndex().sort((a, b) => (b.date || '').localeCompare(a.date || '') || b.updated - a.updated);
  const live = idx.filter(g => g.status !== 'final'), done = idx.filter(g => g.status === 'final');
  const teams = store.teams();
  const last = store.lastBackup();
  const stale = done.length && (!last || Date.now() - last > 7 * 864e5);
  const item = g => `<button class="gitem" data-act="open" data-id="${g.id}">
      <div class="t"><b>${esc(g.vis)} at ${esc(g.home)}</b><span class="muted">${esc(fmtDate(g.date))}${g.gameNo ? ' · Game ' + esc(g.gameNo) : ''} · ${g.grade}th grade</span></div>
      ${g.score ? `<span class="sc">${g.score.vis}–${g.score.home}</span>` : ''}
      <span class="pill ${g.status === 'final' ? 'ok' : g.status === 'live' ? 'warn' : 'mut'}">${g.status === 'final' ? 'Final' : g.status === 'live' ? 'In progress' : 'Setting up'}</span></button>`;
  el.innerHTML = `<div class="body">
    <div class="home-top"><h1>🏀 Score Sheet</h1><span class="muted">${DEMO ? '<span class="pill warn">DEMO — made-up teams</span> ' : ''}CYO basketball · v${VERSION}</span>${DEMO ? '' : '<a class="tourlink" href="tour/" target="_blank" rel="noopener">▶ Take the tour</a>'}</div>
    <div class="tiles">
      <button class="tile main" data-act="newGame"><b>＋ New game</b><span>Pick the grade and both teams, check players in, tip off.</span></button>
      <button class="tile" data-act="teams"><b>Teams</b><span>${teams.length ? `${teams.length} saved team${teams.length === 1 ? '' : 's'}` : 'Save your team and opponents'}</span></button>
      <button class="tile" data-act="settings"><b>Settings &amp; backup</b><span>${last ? 'Last backup ' + new Date(last).toLocaleDateString() : 'Not backed up yet'}</span></button>
    </div>
    ${stale ? `<div class="msg w" style="margin:0 0 14px">Your season is only on this iPad. <button class="linkbtn" data-act="settings">Back it up</button> so a lost or reset iPad doesn't lose it.</div>` : ''}
    ${live.length ? `<div class="card" style="margin-bottom:14px"><h2>In progress</h2><div class="glist">${live.map(item).join('')}</div></div>` : ''}
    <div class="card"><h2>Season history</h2>${done.length ? `<div class="glist">${done.map(item).join('')}</div>` : '<div class="empty">Finished games appear here.</div>'}</div>
  </div>`;
  bind(el, {
    newGame: () => newGame(),
    teams: () => go('#/teams'),
    settings: () => go('#/settings'),
    open: b => {
      const g = store.game(b.dataset.id); if (!g) return;
      go(`#/game/${g.id}/${g.status === 'final' ? 'end' : g.status === 'live' ? 'live' : 'setup'}`);
    },
  });
}

function newGame() {
  const s = store.settings();
  const teams = store.teams();
  const grade = teams[0]?.grade || 6;
  const g = {
    id: uid(), v: 1, status: 'setup', created: Date.now(),
    info: { date: todayIso(), time: '', gameNo: '', location: s.location, conference: s.conference, gender: teams[0]?.gender || 'B', actualStart: '', finished: '' },
    rules: presetFor(grade, s.bonusPer),
    teams: { home: emptySide(), vis: emptySide() },
    events: [],
    end: { scoreboardOk: null, officialsOnTime: null, ejected: null, injured: null, scorer: s.scorer, timer: s.timer, refs: ['', ''], issue: '', },
  };
  store.saveGame(g);
  go(`#/game/${g.id}/setup`);
}
const emptySide = () => ({ teamId: null, name: '', color: '#64748b', coach: '', uniform: '', roster: [] });

// ---------------------------------------------------------------- teams
function renderTeams(el) {
  const teams = store.teams().sort((a, b) => a.name.localeCompare(b.name));
  el.innerHTML = `<div class="hdr"><div class="side"><button class="back" data-act="home">‹ Home</button></div><h1>Teams</h1>
    <div class="side r"><button class="primary" data-act="add">＋ New team</button></div></div>
    <div class="body"><div class="card" style="max-width:760px;margin:0 auto">
      ${teams.length ? `<div class="tlist">${teams.map(t => `<button data-act="edit" data-id="${t.id}" style="--tc:${t.color}">
        <span style="display:flex;align-items:center;gap:10px"><span class="sw"></span>${esc(t.name)} · ${t.grade}th ${t.gender === 'G' ? 'Girls' : 'Boys'}</span>
        <span class="muted" style="font-size:13px">${t.players.length} player${t.players.length === 1 ? '' : 's'} ›</span></button>`).join('')}</div>`
        : '<div class="empty">No saved teams yet. Add your own team first, then opponents as you meet them (you can also add an opponent when setting up a game).</div>'}
    </div></div>`;
  bind(el, {
    home: () => go('#/'),
    add: () => { const t = newTeam(); store.saveTeam(t); go(`#/team/${t.id}`); },
    edit: b => go(`#/team/${b.dataset.id}`),
  });
}
export function newTeam(name = '', grade = 6, gender = 'B') {
  const used = new Set(store.teams().map(t => t.color));
  return { id: uid(), name, grade, gender, color: COLORS.find(c => !used.has(c)) || COLORS[0], coach: '', uniform: '', players: [] };
}

function renderTeam(el, id) {
  const t = store.team(id);
  if (!t) return go('#/teams');
  const draw = () => {
    const counts = {}; t.players.forEach(p => { const n = String(p.n).trim(); if (n) counts[n] = (counts[n] || 0) + 1; });
    const odd = t.players.filter(p => p.n && !LEGAL_NUMBERS.includes(String(p.n).trim())).map(p => p.n);
    el.innerHTML = `<div class="hdr"><div class="side"><button class="back" data-act="back">‹ Teams</button></div><h1>${esc(t.name || 'New team')}</h1>
      <div class="side r"><button class="danger" data-act="del">Delete</button></div></div>
      <div class="body"><div class="grid2">
        <div class="col"><div class="card"><h2>Team</h2>
          <div class="row"><div class="field"><label>Team name</label><input name="name" value="${esc(t.name)}" placeholder="e.g. St. Mary Blue" autocomplete="off"></div></div>
          <div class="row"><div class="field"><label>Grade</label><div class="seg">${[5, 6, 7, 8].map(g => `<button data-act="grade" data-v="${g}" class="${t.grade === g ? 'on' : ''}">${g}th</button>`).join('')}</div></div>
            <div class="field" style="flex:.8"><label>Boys / Girls</label><div class="seg"><button data-act="gender" data-v="B" class="${t.gender !== 'G' ? 'on' : ''}">Boys</button><button data-act="gender" data-v="G" class="${t.gender === 'G' ? 'on' : ''}">Girls</button></div></div></div>
          <div class="row"><div class="field"><label>Coach</label><input name="coach" value="${esc(t.coach)}" autocomplete="off"></div>
            <div class="field" style="flex:.7"><label>Uniform color</label><input name="uniform" value="${esc(t.uniform)}" autocomplete="off"></div></div>
          <div class="field"><label>Color on screen</label><div class="swatches">${COLORS.map(c => `<button data-act="color" data-v="${c}" style="background:${c}" class="${t.color === c ? 'on' : ''}" aria-label="color"></button>`).join('')}</div></div>
        </div></div>
        <div class="col"><div class="card"><h2>Roster · ${t.players.length} player${t.players.length === 1 ? '' : 's'}</h2>
          <div class="prow muted" style="font-size:12px;font-weight:600;margin-bottom:4px"><span>Number</span><span>Name</span><span></span></div>
          ${t.players.map((p, i) => `<div class="prow"><input name="pn" data-i="${i}" value="${esc(p.n)}" inputmode="numeric" class="${counts[String(p.n).trim()] > 1 ? 'err' : ''}" autocomplete="off">
            <input name="pnm" data-i="${i}" value="${esc(p.nm)}" placeholder="First and last name" autocomplete="off"><button class="xbtn" data-act="rm" data-i="${i}">✕</button></div>`).join('')}
          <button class="ghost" data-act="addp" style="margin-top:6px">＋ Add player</button>
          ${Object.values(counts).some(c => c > 1) ? '<div class="msg bad">Two players share a number. Numbers must be different (0 and 00 count as different).</div>' : ''}
          ${odd.length ? `<div class="msg w">Not a standard uniform number: ${odd.map(esc).join(', ')}. Allowed: 0–5, 10–15, 20–25, 30–35, 40–45, 50–55 and 00.</div>` : ''}
          <div class="note" style="margin-top:8px">Guests are added at check-in, not here.</div>
        </div></div>
      </div></div>`;
  };
  const save = () => store.saveTeam(t);
  draw();
  bind(el, {
    back: () => { t.players.sort(jerseySort); t.players = t.players.filter(p => String(p.n).trim() || p.nm.trim()); save(); go('#/teams'); },
    del: async () => { if (await confirmBox('Delete this team?', `${t.name || 'This team'} and its roster will be removed. Games already played keep their own copy.`, 'Delete', true)) { store.deleteTeam(t.id); go('#/teams'); } },
    grade: b => { t.grade = +b.dataset.v; save(); draw(); },
    gender: b => { t.gender = b.dataset.v; save(); draw(); },
    color: b => { t.color = b.dataset.v; save(); draw(); },
    addp: () => { t.players.push({ id: uid(), n: '', nm: '' }); save(); draw(); const ins = el.querySelectorAll('input[name=pn]'); ins[ins.length - 1]?.focus(); },
    rm: b => { t.players.splice(+b.dataset.i, 1); save(); draw(); },
    input: f => {
      if (['name', 'coach', 'uniform'].includes(f.name)) { t[f.name] = f.value; save(); if (f.name === 'name') $('.hdr h1', el).textContent = f.value || 'New team'; }
      if (f.name === 'pn') { t.players[+f.dataset.i].n = f.value.trim(); save(); }
      if (f.name === 'pnm') { t.players[+f.dataset.i].nm = f.value; save(); }
    },
    change: f => { if (f.name === 'pn') draw(); },
  });
}

// ---------------------------------------------------------------- settings
function renderSettings(el) {
  const s = store.settings();
  const last = store.lastBackup();
  const games = store.gameIndex().length, teams = store.teams().length;
  el.innerHTML = `<div class="hdr"><div class="side"><button class="back" data-act="home">‹ Home</button></div><h1>Settings &amp; backup</h1><div class="side r"></div></div>
    <div class="body"><div class="grid2">
      <div class="col"><div class="card"><h2>Defaults for new games</h2>
        <div class="row"><div class="field"><label>Scorer (you)</label><input name="scorer" value="${esc(s.scorer)}" autocomplete="off"></div>
          <div class="field"><label>Timer</label><input name="timer" value="${esc(s.timer)}" autocomplete="off"></div></div>
        <div class="row"><div class="field"><label>Location</label><input name="location" value="${esc(s.location)}" autocomplete="off"></div>
          <div class="field" style="flex:.6"><label>Conference</label><input name="conference" value="${esc(s.conference)}" autocomplete="off"></div></div>
        <div class="field"><label>Team-foul bonus counts per</label><div class="seg">
          <button data-act="bonus" data-v="quarter" class="${s.bonusPer !== 'half' ? 'on' : ''}">Quarter (national rule)</button>
          <button data-act="bonus" data-v="half" class="${s.bonusPer === 'half' ? 'on' : ''}">Half (as on the paper form)</button></div></div>
        <div class="note" style="margin-top:8px">The CYO rulebook doesn't change the national high-school rule, which resets team fouls each quarter and gives two shots from the 5th. The paper form still tallies them by half; the printout does that either way.</div>
      </div></div>
      <div class="col"><div class="card"><h2>Backup</h2>
        <p class="note" style="margin-top:0">Everything is kept on this iPad only: ${teams} team${teams === 1 ? '' : 's'}, ${games} game${games === 1 ? '' : 's'}. A backup is one file you can save to Files or iCloud Drive, or email to yourself.</p>
        <div class="row"><button class="primary" data-act="backup">Back up everything</button><button class="ghost" data-act="restorePick">Restore from a backup…</button></div>
        <input type="file" accept=".json,application/json" id="restoreFile" style="display:none">
        <div class="note">${last ? 'Last backup: ' + new Date(last).toLocaleString() : 'Not backed up yet.'}</div>
        <div class="note" id="persist"></div>
      </div>
      <div class="card"><h2>About</h2><div class="note">Score Sheet v${VERSION}. Rules from the Cleveland CYO 2026–27 grade-school basketball rulebook (grades 5–8). Keep the paper sheet official until the league approves the app.</div></div></div>
    </div></div>`;
  const save = () => store.saveSettings(s);
  if (navigator.storage?.persisted) navigator.storage.persisted().then(p => { const n = $('#persist', el); if (n) n.textContent = p ? 'This iPad will keep the data (storage is persistent).' : 'Tip: add this app to the Home Screen so the iPad keeps its data.'; });
  bind(el, {
    home: () => go('#/'),
    bonus: b => { s.bonusPer = b.dataset.v; save(); renderSettings(el); },
    input: f => { if (f.name in s) { s[f.name] = f.value; save(); } },
    backup: async () => {
      const data = store.backupData();
      const r = await shareFile(`score-sheet-backup-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(data, null, 1));
      if (r !== 'cancelled' && r !== 'failed') { store.markBackedUp(); toast('Backup made.'); renderSettings(el); }
    },
    restorePick: () => $('#restoreFile', el).click(),
    change: async f => {
      if (f.id !== 'restoreFile' || !f.files[0]) return;
      try {
        const data = JSON.parse(await f.files[0].text());
        const ok = await confirmBox('Replace everything with this backup?', `The backup from ${data.exported ? new Date(data.exported).toLocaleString() : 'an unknown date'} has ${data.teams?.length || 0} teams and ${data.games?.length || 0} games. What is on this iPad now will be replaced.`, 'Replace', true);
        if (!ok) return;
        store.restore(data); toast('Restored.'); go('#/');
      } catch (e) { modal({ title: 'Could not restore', body: `<p>${esc(e.message)}</p>` }); }
    },
  });
}

// ---------------------------------------------------------------- start
// The demo page talks to the app through this (same origin, inside an iframe).
window.scoreSheet = { go, store, resetDemo: () => { store.resetDemo(); seedDemo(store); store.markSeeded(); go('#/'); } };
window.addEventListener('hashchange', route);
if (DEMO) {
  if (!store.isSeeded()) { seedDemo(store); store.markSeeded(); }
  // The guided tour (demo page around this frame) drives the app with messages:
  // {ss:'reset'}, {ss:'go', hash}, {ss:'steps', steps:[{click:'selector'} | {wait:ms}]}.
  window.addEventListener('message', async e => {
    const m = e.data;
    if (!m || typeof m !== 'object' || !m.ss) return;
    if (m.ss === 'ping') e.source && e.source.postMessage({ ss: 'ready' }, '*');
    if (m.ss === 'reset') window.scoreSheet.resetDemo();
    if (m.ss === 'go' && typeof m.hash === 'string' && m.hash.startsWith('#/')) {
      document.querySelectorAll('.overlay').forEach(x => x.remove());
      go(m.hash);
    }
    if (m.ss === 'steps' && Array.isArray(m.steps)) {
      for (const s of m.steps) {
        await new Promise(r => setTimeout(r, s.wait || 120));
        if (s.click) document.querySelector(s.click)?.click();
      }
    }
  });
  if (parent !== window) parent.postMessage({ ss: 'ready' }, '*');
  document.title = 'Score Sheet — demo';
} else {
  askPersistent();
  if ('serviceWorker' in navigator && location.protocol !== 'file:' && !location.search.includes('nosw')) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
}
route();
