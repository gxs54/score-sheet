// Game setup (grade, teams) and check-in (who is here, guests, starters).
import { store } from '../store.js';
import { esc, bind, toast, modal, confirmBox, COLORS, nowHm } from '../ui.js';
import { presetFor, jerseySort, COMMON, LEGAL_NUMBERS } from '../rules.js';
import { uid, startCheck, validateRoster, playingRoster, derive, SIDES } from '../engine.js';
import { newTeam } from '../app.js';

const SIDE_LABEL = { home: 'Home team', vis: 'Visiting team' };

export function rulesList(R) {
  return `<ul class="rules">
    <li><b>Quarters:</b> ${esc(R.text.quarters)}</li>
    <li><b>Participation:</b> ${esc(R.text.participation)}</li>
    <li><b>Substitution:</b> ${esc(COMMON.substitution)}</li>
    <li><b>Timeouts:</b> ${esc(COMMON.timeoutText)}</li>
    <li><b>Team fouls:</b> bonus (two shots) from the 5th team foul each ${R.bonusPer === 'half' ? 'half' : 'quarter'}. 5 personal fouls and a player is out.</li>
    <li><b>Point differential:</b> ${R.diff}. ${esc(R.text.other)}</li>
  </ul>`;
}

function rosterFromTeam(team) {
  return team.players.slice().sort(jerseySort).map(p => ({ id: p.id, n: String(p.n), nm: p.nm, guest: false, st: 'p', why: '', starter: false }));
}

// ---------------------------------------------------------------- setup
export function renderSetup(el, g, go) {
  const save = () => store.saveGame(g);
  const picking = { home: !g.teams.home.teamId && !g.teams.home.name, vis: !g.teams.vis.teamId && !g.teams.vis.name };
  const draw = () => {
    const R = g.rules, info = g.info;
    const ready = g.teams.home.name && g.teams.vis.name && (g.teams.home.teamId !== g.teams.vis.teamId || !g.teams.home.teamId);
    const sideCard = side => {
      const t = g.teams[side];
      if (t.name && !picking[side]) {
        const saved = t.teamId && store.team(t.teamId);
        return `<div class="card"><h2>${SIDE_LABEL[side]}</h2>
          <div class="teamtile" style="--tc:${t.color}"><div class="swatch"></div>
            <div style="flex:1;min-width:0"><div style="font-size:18px;font-weight:800">${esc(t.name)}</div>
            <div class="muted" style="font-size:13px">${saved ? `Saved team · ${saved.players.length} on the roster` : 'New team'}</div></div>
            <button class="ghost" data-act="change" data-side="${side}">Change</button></div>
          <div class="row" style="margin-top:12px"><div class="field"><label>Coach</label><input name="coach" data-side="${side}" value="${esc(t.coach)}" autocomplete="off"></div>
            <div class="field" style="flex:.6"><label>Uniform color</label><input name="uniform" data-side="${side}" value="${esc(t.uniform)}" autocomplete="off"></div></div></div>`;
      }
      const other = g.teams[side === 'home' ? 'vis' : 'home'].teamId;
      const all = store.teams().filter(x => x.id !== other);
      const match = all.filter(x => x.grade === R.grade && x.gender === info.gender), rest = all.filter(x => !match.includes(x));
      const btn = x => `<button data-act="pick" data-side="${side}" data-id="${x.id}" style="--tc:${x.color}"><span style="display:flex;align-items:center;gap:10px"><span class="sw"></span>${esc(x.name)} · ${x.grade}th ${x.gender === 'G' ? 'Girls' : 'Boys'}</span><span class="muted" style="font-size:13px">${x.players.length} players</span></button>`;
      return `<div class="card"><h2>${SIDE_LABEL[side]}</h2>
        <div class="tlist">${match.map(btn).join('')}${rest.length ? `<div class="muted" style="font-size:12px;margin-top:4px">Other grades</div>${rest.map(btn).join('')}` : ''}</div>
        <div class="row" style="margin-top:10px"><div class="field"><input name="newname" data-side="${side}" placeholder="New team name (add players at check-in)" autocomplete="off"></div>
          <button class="ghost" data-act="newteam" data-side="${side}">＋ Add</button></div></div>`;
    };
    el.innerHTML = `<div class="hdr"><div class="side"><button class="back" data-act="home">‹ Home</button></div><h1>New game</h1>
      <div class="side r"><button class="danger" data-act="discard">Discard</button><button class="primary" data-act="next" ${ready ? '' : 'disabled'}>Check-in ›</button></div></div>
      <div class="body"><div class="grid2">
        <div class="col">
          <div class="card"><h2>Game</h2>
            <div class="row"><div class="field"><label>Date</label><input type="date" name="date" value="${esc(info.date)}"></div>
              <div class="field"><label>Scheduled start</label><input type="time" name="time" value="${esc(info.time)}"></div>
              <div class="field" style="flex:.6"><label>Game #</label><input name="gameNo" value="${esc(info.gameNo)}" inputmode="numeric" autocomplete="off"></div></div>
            <div class="row"><div class="field"><label>Location</label><input name="location" value="${esc(info.location)}" autocomplete="off"></div>
              <div class="field" style="flex:.7"><label>Conference</label><input name="conference" value="${esc(info.conference)}" autocomplete="off"></div></div>
            <div class="row"><div class="field" style="flex:.8"><label>Boys / Girls</label>
                <div class="seg"><button data-act="gender" data-v="B" class="${info.gender !== 'G' ? 'on' : ''}">Boys</button><button data-act="gender" data-v="G" class="${info.gender === 'G' ? 'on' : ''}">Girls</button></div></div>
              <div class="field"><label>Level of play (loads the rules)</label>
                <div class="seg">${[5, 6, 7, 8].map(n => `<button data-act="grade" data-v="${n}" class="${R.grade === n ? 'on' : ''}">${n}th</button>`).join('')}</div></div></div>
          </div>
          <div class="card"><h2>Rules for ${esc(R.label)} · 2026–27 rulebook</h2>${rulesList(R)}</div>
        </div>
        <div class="col">${sideCard('home')}
          <div style="text-align:center;margin:-6px 0"><button class="ghost" data-act="swap" style="padding:6px 14px;font-size:13px;min-height:34px">⇅ Swap home and visitor</button></div>
          ${sideCard('vis')}</div>
      </div></div>`;
  };
  const setTeam = (side, team) => {
    g.teams[side] = { teamId: team.id, name: team.name, color: team.color, coach: team.coach, uniform: team.uniform, roster: rosterFromTeam(team) };
    picking[side] = false;
    if (g.teams.home.color === g.teams.vis.color && g.teams.home.name) {
      const used = new Set([g.teams.home.color]);
      g.teams[side].color = COLORS.find(c => !used.has(c));
    }
    save(); draw();
  };
  draw();
  bind(el, {
    home: () => go('#/'),
    discard: async () => { if (await confirmBox('Discard this game?', 'The setup so far is deleted. Saved teams are kept.', 'Discard', true)) { store.deleteGame(g.id); go('#/'); } },
    next: () => go(`#/game/${g.id}/check`),
    gender: b => { g.info.gender = b.dataset.v; save(); draw(); },
    grade: b => { g.rules = presetFor(+b.dataset.v, store.settings().bonusPer); save(); draw(); },
    change: b => { picking[b.dataset.side] = true; draw(); },
    pick: b => setTeam(b.dataset.side, store.team(b.dataset.id)),
    newteam: b => {
      const side = b.dataset.side, inp = el.querySelector(`input[name=newname][data-side=${side}]`);
      const name = inp.value.trim(); if (!name) { inp.focus(); return; }
      const t = newTeam(name, g.rules.grade, g.info.gender); store.saveTeam(t); setTeam(side, t);
    },
    swap: () => { [g.teams.home, g.teams.vis] = [g.teams.vis, g.teams.home]; [picking.home, picking.vis] = [picking.vis, picking.home]; save(); draw(); },
    input: f => {
      if (f.dataset.side && (f.name === 'coach' || f.name === 'uniform')) { g.teams[f.dataset.side][f.name] = f.value; save(); return; }
      if (f.name in g.info) { g.info[f.name] = f.value; save(); }
    },
  });
}

// ---------------------------------------------------------------- check-in
export function renderCheck(el, g, go) {
  const save = () => store.saveGame(g);
  const live = g.status !== 'setup';
  const draw = () => {
    const S = live ? derive(g) : null;
    const probs = live ? { home: [], vis: [] } : startCheck(g);
    const blocking = SIDES.some(s => probs[s].some(p => p.level === 'error'));
    const col = side => {
      const t = g.teams[side];
      const { errors } = validateRoster(t);
      const errById = Object.fromEntries(errors.map(e => [e.id, e.msg]));
      const playing = playingRoster(t), nS = playing.filter(p => p.starter).length, want = Math.min(5, playing.length);
      const R = g.rules, req = R.participation.find(r => playing.length <= r.maxPlayers);
      const sit = R.sitOut && playing.length >= R.sitOut.minPlayers;
      const played = id => S && S.played[side][id] && S.played[side][id].size > 0;
      const row = p => {
        const locked = live && played(p.id);
        return `<div class="crow ${p.st !== 'p' ? 'dim' : ''} ${errById[p.id] ? 'err' : ''}">
          <span class="num">${esc(p.n || '?')}</span>
          <span style="min-width:0"><button class="linkbtn" data-act="editp" data-side="${side}" data-id="${p.id}" style="color:inherit;font-weight:600;padding:4px 0;text-align:left;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:100%">${esc(p.nm || '(no name)')}</button>
            ${errById[p.id] ? `<span class="pill bad">${esc(errById[p.id])}</span>` : ''}${p.st === 'n' ? `<div class="why">${esc(p.why || 'reason not given — tap the name')}</div>` : ''}</span>
          <button class="st ${p.st}" data-act="st" data-side="${side}" data-id="${p.id}" ${locked ? 'disabled' : ''}>${p.st === 'p' ? '✓ Playing' : p.st === 'n' ? 'Here, not playing' : 'Not here'}</button>
          <span><button class="gbtn ${p.guest ? 'on' : ''}" data-act="guest" data-side="${side}" data-id="${p.id}" ${live ? 'disabled' : ''}>GUEST</button></span>
          ${live ? '<span></span>' : `<button class="sbtn ${p.starter && p.st === 'p' ? 'on' : ''}" data-act="starter" data-side="${side}" data-id="${p.id}" ${p.st !== 'p' ? 'disabled' : ''}>S</button>`}</div>`;
      };
      const regs = t.roster.filter(p => !p.guest).sort(jerseySort), gs = t.roster.filter(p => p.guest).sort(jerseySort);
      return `<div class="tcard" style="--tc:${t.color}"><div class="tbar"></div>
        <div class="thead"><div class="nm"><span class="sw"></span>${esc(t.name)} <span class="pill mut">${side === 'home' ? 'HOME' : 'VISITOR'}</span>
          ${live ? '' : `<span style="margin-left:auto" class="pill ${nS === want && want >= 4 ? 'ok' : 'warn'}">Starters ${nS}/${want}${nS === want && want >= 4 ? ' ✓' : ''}</span>`}</div>
          <div class="rule"><b>${playing.length} playing</b> → each needs <b>${req.min} segment${req.min > 1 ? 's' : ''}</b> by ${req.by === 7 ? 'the middle of Q4' : 'the end of Q3'}${req.eachHalf ? ', at least one in each half' : ''}${sit ? ` · everyone sits at least 1 segment${R.sitOut.windows.length > 1 ? ' in each half' : ''}` : ''}</div></div>
        ${probs[side].length ? `<div class="probs">${probs[side].map(p => `<div class="msg ${p.level === 'error' ? 'bad' : 'w'}">${esc(p.msg)}</div>`).join('')}</div>` : ''}
        <div class="colhd"><span>#</span><span>Player</span><span>Status</span><span>Guest</span><span>${live ? '' : 'Start'}</span></div>
        ${regs.map(row).join('') || '<div class="empty" style="padding:14px">No players yet — add them below.</div>'}
        ${gs.length ? `<div class="glabel">Guest players</div>${gs.map(row).join('')}` : ''}
        <div class="addrow"><input name="addn" data-side="${side}" placeholder="#" inputmode="numeric" style="width:64px" autocomplete="off">
          <input name="addnm" data-side="${side}" placeholder="Name" style="flex:1;min-width:0" autocomplete="off">
          <button class="ghost" data-act="add" data-side="${side}" data-guest="0" style="min-height:40px;padding:6px 10px">＋ Player</button>
          <button class="ghost" data-act="add" data-side="${side}" data-guest="1" style="min-height:40px;padding:6px 10px">＋ Guest</button></div>
      </div>`;
    };
    el.innerHTML = `<div class="hdr"><div class="side"><button class="back" data-act="back">‹ ${live ? 'Back to game' : 'Setup'}</button></div>
      <h1>${live ? 'Roster · game in progress' : 'Check-in'}${g.info.gameNo ? ' · Game ' + esc(g.info.gameNo) : ''}</h1>
      <div class="side r">${live ? '' : `<button class="primary" data-act="start" ${blocking ? 'disabled' : ''}>Start game ›</button>`}</div></div>
      <div class="body">
        <div class="note" style="margin-bottom:10px">${live
          ? 'A player who arrives late: set them to <b>✓ Playing</b> — the app records when they arrived (2nd half = half the minimum). Players who have already played cannot be changed here.'
          : 'Tap a status to cycle <b>Playing → Here, not playing → Not here</b>. Tap <b>S</b> to pick the starters. Tap a name to fix a number or name, or give the reason someone is not playing (it goes on the form).'}</div>
        <div class="ckgrid">${col('home')}${col('vis')}</div></div>`;
  };
  const find = (side, id) => g.teams[side].roster.find(p => p.id === id);
  draw();
  bind(el, {
    back: () => go(`#/game/${g.id}/${live ? 'live' : 'setup'}`),
    st: b => {
      const p = find(b.dataset.side, b.dataset.id);
      const before = p.st;
      p.st = p.st === 'p' ? 'n' : p.st === 'n' ? 'a' : 'p';
      if (p.st !== 'p') p.starter = false;
      if (live) {
        g.events = g.events.filter(e => !(e.type === 'arrive' && e.pid === p.id && e.side === b.dataset.side));
        if (p.st === 'p' && before !== 'p') { g.events.push({ id: uid(), t: Date.now(), type: 'arrive', side: b.dataset.side, pid: p.id }); toast(`#${p.n} ${p.nm} checked in late.`); }
      }
      save(); draw();
    },
    guest: b => { const p = find(b.dataset.side, b.dataset.id); p.guest = !p.guest; save(); draw(); },
    starter: b => {
      const side = b.dataset.side, p = find(side, b.dataset.id);
      const want = Math.min(5, playingRoster(g.teams[side]).length);
      if (!p.starter && playingRoster(g.teams[side]).filter(x => x.starter).length >= want) { toast(`Already ${want} starters — tap one to take them off first.`); return; }
      p.starter = !p.starter; save(); draw();
    },
    editp: async b => {
      const side = b.dataset.side, p = find(side, b.dataset.id);
      const r = await modal({
        title: `Player · ${g.teams[side].name}`,
        body: `<div class="row"><div class="field" style="flex:.35"><label>Number</label><input name="n" value="${esc(p.n)}" inputmode="numeric" autocomplete="off"></div>
          <div class="field"><label>Name</label><input name="nm" value="${esc(p.nm)}" autocomplete="off"></div></div>
          <div class="field"><label>Reason not playing (only if “Here, not playing”; goes on the form — no medical details)</label><input name="why" value="${esc(p.why)}" placeholder="e.g. missed practice, coach's decision" autocomplete="off"></div>`,
        buttons: [...(live ? [] : [{ label: 'Remove from this game', value: 'rm', danger: true }]), { label: 'Cancel', value: false }, { label: 'Save', value: true, primary: true }],
      });
      if (r.value === 'rm') { g.teams[side].roster = g.teams[side].roster.filter(x => x !== p); save(); draw(); return; }
      if (!r.value) return;
      p.n = r.values.n.trim(); p.nm = r.values.nm.trim(); p.why = r.values.why.trim();
      if (p.n && !LEGAL_NUMBERS.includes(p.n)) toast(`#${p.n} is not a standard uniform number — check it.`);
      save(); draw();
    },
    add: b => {
      const side = b.dataset.side, guest = b.dataset.guest === '1';
      const nIn = el.querySelector(`input[name=addn][data-side=${side}]`), nmIn = el.querySelector(`input[name=addnm][data-side=${side}]`);
      const n = nIn.value.trim(), nm = nmIn.value.trim();
      if (!n) { nIn.focus(); return; }
      const p = { id: uid(), n, nm, guest, st: 'p', why: '', starter: false };
      g.teams[side].roster.push(p);
      if (live) g.events.push({ id: uid(), t: Date.now(), type: 'arrive', side, pid: p.id });
      // A regular (not a guest) is also added to the saved team, so it's there next game.
      if (!guest && g.teams[side].teamId) {
        const team = store.team(g.teams[side].teamId);
        if (team && !team.players.some(x => String(x.n) === n)) { team.players.push({ id: p.id, n, nm }); team.players.sort(jerseySort); store.saveTeam(team); }
      }
      save(); draw();
      const again = el.querySelector(`input[name=addn][data-side=${side}]`); again && again.focus();
    },
    start: async () => {
      const probs = startCheck(g);
      const warns = SIDES.flatMap(s => probs[s].filter(p => p.level === 'warn').map(p => `${g.teams[s].name}: ${p.msg}`));
      if (warns.length && !(await confirmBox('Start anyway?', warns.join(' '), 'Start game'))) return;
      const lineups = {};
      for (const s of SIDES) lineups[s] = playingRoster(g.teams[s]).filter(p => p.starter).map(p => p.id);
      g.events = [{ id: uid(), t: Date.now(), type: 'start', lineups }];
      g.status = 'live';
      if (!g.info.actualStart) g.info.actualStart = nowHm();
      save(); go(`#/game/${g.id}/live`);
    },
  });
}
