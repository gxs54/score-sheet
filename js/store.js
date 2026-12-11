// Everything lives in this iPad's own storage (localStorage). Nothing is sent anywhere.
// Every change is saved at once, so closing the app or a dead battery loses nothing.
// A backup file (Settings → Back up) is the only way data leaves the iPad.

// Demo mode (index.html?demo) keeps its own data under a separate prefix.
export const DEMO = typeof window !== 'undefined' && (!!window.SS_DEMO || new URLSearchParams(location.search).has('demo'));
const P = DEMO ? 'ssdemo.' : 'ss.';
const K = { teams: P + 'teams', games: P + 'games', settings: P + 'settings', game: id => P + 'game.' + id, lastBackup: P + 'lastBackup', seeded: P + 'seeded' };

// Some embedded viewers block localStorage; then keep data in memory for the visit.
const mem = new Map();
const ls = (() => { try { const t = '__ss_test'; localStorage.setItem(t, '1'); localStorage.removeItem(t); return localStorage; } catch { return null; } })();
const raw = {
  get: k => (ls ? ls.getItem(k) : mem.has(k) ? mem.get(k) : null),
  set: (k, v) => (ls ? ls.setItem(k, v) : mem.set(k, v)),
  del: k => (ls ? ls.removeItem(k) : mem.delete(k)),
  keys: () => (ls ? Object.keys(ls) : [...mem.keys()]),
};
export const storageIsMemoryOnly = !ls;
const read = (k, dflt) => { try { const v = raw.get(k); return v ? JSON.parse(v) : dflt; } catch { return dflt; } };
const write = (k, v) => raw.set(k, JSON.stringify(v));

export const DEFAULT_SETTINGS = { scorer: '', timer: '', location: '', conference: '', bonusPer: 'quarter', paper: 'letter' };

export const store = {
  settings() { return { ...DEFAULT_SETTINGS, ...read(K.settings, {}) }; },
  saveSettings(s) { write(K.settings, s); },

  teams() { return read(K.teams, []); },
  saveTeams(list) { write(K.teams, list); },
  team(id) { return this.teams().find(t => t.id === id); },
  saveTeam(team) {
    const list = this.teams(); const i = list.findIndex(t => t.id === team.id);
    if (i >= 0) list[i] = team; else list.push(team);
    this.saveTeams(list);
  },
  deleteTeam(id) { this.saveTeams(this.teams().filter(t => t.id !== id)); },

  // The index holds a small summary per game so the list screen never loads every game.
  gameIndex() { return read(K.games, []); },
  game(id) { return read(K.game(id), null); },
  saveGame(g) {
    g.updated = Date.now();
    write(K.game(g.id), g);
    const idx = this.gameIndex().filter(x => x.id !== g.id);
    idx.push({ id: g.id, status: g.status, date: g.info.date, gameNo: g.info.gameNo, grade: g.rules.grade,
      home: g.teams.home.name, vis: g.teams.vis.name, score: g.summaryScore || null, updated: g.updated });
    write(K.games, idx);
  },
  deleteGame(id) { raw.del(K.game(id)); write(K.games, this.gameIndex().filter(x => x.id !== id)); },

  // Demo only: wipe the demo's own data (never the real games, which use another prefix).
  isSeeded() { return !!read(K.seeded, false); },
  markSeeded() { write(K.seeded, true); },
  resetDemo() { if (!DEMO) return; for (const k of raw.keys()) if (k.startsWith(P)) raw.del(k); },

  lastBackup() { return read(K.lastBackup, null); },
  backupData() {
    return { app: 'score-sheet', version: 1, exported: new Date().toISOString(), settings: this.settings(), teams: this.teams(),
      games: this.gameIndex().map(x => this.game(x.id)).filter(Boolean) };
  },
  markBackedUp() { write(K.lastBackup, Date.now()); },
  restore(data) {
    if (!data || data.app !== 'score-sheet' || !Array.isArray(data.games)) throw new Error('This file is not a Score Sheet backup.');
    for (const x of this.gameIndex()) raw.del(K.game(x.id));
    write(K.games, []);
    this.saveSettings({ ...DEFAULT_SETTINGS, ...(data.settings || {}) });
    this.saveTeams(data.teams || []);
    for (const g of data.games) this.saveGame(g);
  },
};

// Ask the browser not to clear our storage under pressure (granted to Home Screen apps).
export async function askPersistent() {
  try { if (navigator.storage && navigator.storage.persist) return await navigator.storage.persist(); } catch { /* ignore */ }
  return false;
}
