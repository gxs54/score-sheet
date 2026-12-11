// End of game: check the score against the scoreboard, settle segment credits,
// fill the form's questions and sign-off names, then finalize (lock) the game.
import { store } from '../store.js';
import { esc, bind, toast, confirmBox, shareText, fmtDate } from '../ui.js';
import { jerseySort, slotLabel, bySlotText } from '../rules.js';
import { uid, derive, SIDES, pById, playingRoster, participation, summaryText, REASONS, ftText } from '../engine.js';

export function renderEnd(el, g, go) {
  if (g.status === 'setup') return go(`#/game/${g.id}/setup`);
  let S = derive(g);
  let tab = 'home';
  const final = g.status === 'final';
  const E = g.end;
  const save = () => { g.summaryScore = { home: S.score.home, vis: S.score.vis }; store.saveGame(g); };
  const T = s => g.teams[s];
  const pname = (s, id) => { const p = pById(T(s), id); return p ? `#${p.n} ${p.nm}` : '?'; };

  const draw = () => {
    const pers = [...new Set([...Object.keys(S.qScore.home), ...Object.keys(S.qScore.vis)].map(Number))];
    const hasOT = pers.some(p => p > 4) || S.slot > 8;
    const ot = s => pers.filter(p => p > 4).reduce((a, p) => a + (S.qScore[s][p] || 0), 0);
    const qrow = s => `<tr><td><span class="sw" style="--tc:${T(s).color};margin-right:8px;vertical-align:-1px"></span><b>${esc(T(s).name)}</b></td>
      ${[1, 2, 3, 4].map(q => `<td>${S.qScore[s][q] || 0}</td>`).join('')}<td>${hasOT ? ot(s) : '<span class="muted">–</span>'}</td><td class="fin">${S.score[s]}</td></tr>`;
    const yn = (key, label) => `<div class="yn"><span>${label}</span><div class="seg">
      <button data-act="yn" data-k="${key}" data-v="1" class="${E[key] === true ? 'on' : ''}" ${final ? 'disabled' : ''}>Yes</button>
      <button data-act="yn" data-k="${key}" data-v="0" class="${E[key] === false ? 'on' : ''}" ${final ? 'disabled' : ''}>No</button></div></div>`;
    const t = T(tab), part = participation(g, S, tab, Math.min(S.slot, 8));
    const segCells = (side, pid) => {
      const cr = S.credited[side][pid], pl = S.played[side][pid];
      let h = '';
      for (let s = 1; s <= 8; s++) {
        const c = cr && cr.has(s) ? 'c' : pl && pl.has(s) ? 'p' : '';
        h += `<i class="${c}" data-act="${final || s > S.slot ? '' : 'credit'}" data-side="${side}" data-id="${pid}" data-s="${s}"></i>`; if (s === 4) h += '<b></b>';
      }
      return `<div class="segs">${h}</div>`;
    };
    const prow = p => {
      const info = part.players[p.id] || {};
      const pts = Object.values(S.pts[tab][p.id] || {}).flat().reduce((a, b) => a + b, 0);
      const okPill = info.metAll && !info.sitFailed ? `<span class="pill ok">✓ ${info.credits}</span>` : info.needs ? `<span class="pill bad">short ${info.needs}</span>` : `<span class="pill bad">didn't sit</span>`;
      return `<tr><td><span class="num" style="width:32px;height:24px;font-size:12px;--tc:${t.color}">${esc(p.n)}</span></td><td>${esc(p.nm)}${p.guest ? ' <span class="gtag">G</span>' : ''}${info.lateHalf ? ' <span class="pill mut">late</span>' : ''}</td>
        <td style="font-weight:800">${pts}</td><td class="muted">${ftText(S, tab, p.id) || '–'}</td><td>${S.fouls[tab][p.id] || 0}</td><td>${segCells(tab, p.id)}</td><td>${okPill}</td></tr>`;
    };
    const issues = SIDES.flatMap(s => {
      const pp = participation(g, S, s, Math.min(S.slot, 8));
      return playingRoster(T(s)).filter(p => { const i = pp.players[p.id]; return !i.metAll || i.sitFailed; })
        .map(p => { const i = pp.players[p.id]; return `${esc(T(s).name)} ${esc(pname(s, p.id))}: ${i.needs ? `${i.credits} segment${i.credits === 1 ? '' : 's'}, needed ${pp.req.min} by ${bySlotText(pp.req.by)}${pp.req.eachHalf ? ' (1 each half)' : ''}` : 'did not sit a segment'}`; });
    });
    const flags = S.flags;
    const notPlaying = playingRosterNot(t);
    el.innerHTML = `<div class="hdr"><div class="side"><button class="back" data-act="back">‹ ${final ? 'Home' : 'Back to game'}</button></div>
      <h1>${final ? 'Final' : 'End of game'}${g.info.gameNo ? ' · Game ' + esc(g.info.gameNo) : ''}</h1>
      <div class="side r">${final ? '<button class="ghost" data-act="unlock">Unlock to correct</button>' : '<button class="primary" data-act="finalize">Finalize and lock</button>'}</div></div>
      <div class="body"><div class="grid2">
        <div class="col">
          <div class="card"><h2>Score by quarter · ${esc(fmtDate(g.info.date))}</h2>
            <table class="qt"><tr><th></th><th>1</th><th>2</th><th>3</th><th>4</th><th>OT</th><th>Final</th></tr>${qrow('home')}${qrow('vis')}</table>
            ${yn('scoreboardOk', '<b>Does the final match the scoreboard?</b>')}
            ${E.scoreboardOk === false ? '<div class="msg w">Find the difference with the scorer/officials, then fix it in the game log (Back to game → ☰ Log) or add the missing basket.</div>' : ''}</div>
          <div class="card"><div style="display:flex;align-items:center;gap:10px;margin-bottom:8px"><h2 style="margin:0">Players &amp; participation</h2>
              <div class="endtabs" style="margin-left:auto">${SIDES.map(s => `<button data-act="tab" data-s="${s}" class="${tab === s ? 'on' : ''}">${esc(T(s).name)}</button>`).join('')}</div></div>
            <table class="pl"><tr><th>#</th><th>Player</th><th>Pts</th><th title="Free throws made / tried">FT</th><th>Fls</th><th>Segments</th><th>Min ${part.req.min}</th></tr>${playingRoster(t).slice().sort(jerseySort).map(prow).join('')}</table>
            <div class="note" style="margin-top:6px">${final ? '' : 'Tap a segment box to change its credit if the officials decide differently. '}Striped = played but not credited (e.g. 3rd-foul replacement).</div>
            <div class="note" style="margin-top:4px"><b>Unable to participate:</b> ${notPlaying.length ? notPlaying.map(p => `#${esc(p.n)} ${esc(p.nm)} — ${esc(p.why || 'no reason given')}`).join('; ') : 'none'}</div></div>
        </div>
        <div class="col">
          <div class="card"><h2>Participation</h2>
            ${issues.length ? `<div class="msg bad" style="margin-top:0"><b>Not met:</b><br>${issues.join('<br>')}<br>The scorer tells the officials and the site director.</div>` : '<div class="msg ok" style="margin-top:0">✓ Every player on both teams met the participation rule.</div>'}
            ${flags.length ? `<div class="msg n"><b>For the officials to confirm:</b><br>${flags.map(f => `${esc(slotLabel(f.slot))}, ${esc(T(f.side).name)}: ${f.out.map(id => esc(pname(f.side, id))).join(', ')} out, ${f.in.map(id => esc(pname(f.side, id))).join(', ')} in (${esc(REASONS[f.reason] || f.reason)}). Credit is with the player who left; tap the boxes to change it.`).join('<br>')}</div>` : ''}
            <div class="field" style="margin-top:10px"><label>Participation issue to report (players and a short explanation)</label><textarea name="issue" ${final ? 'disabled' : ''}>${esc(E.issue)}</textarea></div></div>
          <div class="card"><h2>Times &amp; officials</h2>
            <div class="row"><div class="field"><label>Actual start</label><input type="time" name="actualStart" data-g="info" value="${esc(g.info.actualStart)}" ${final ? 'disabled' : ''}></div>
              <div class="field"><label>Finished</label><input type="time" name="finished" data-g="info" value="${esc(g.info.finished)}" ${final ? 'disabled' : ''}></div></div>
            <div class="row"><div class="field"><label>Scorer</label><input name="scorer" value="${esc(E.scorer)}" ${final ? 'disabled' : ''} autocomplete="off"></div>
              <div class="field"><label>Timer</label><input name="timer" value="${esc(E.timer)}" ${final ? 'disabled' : ''} autocomplete="off"></div></div>
            <div class="row"><div class="field"><label>Referee</label><input name="ref0" value="${esc(E.refs[0])}" ${final ? 'disabled' : ''} autocomplete="off"></div>
              <div class="field"><label>Referee</label><input name="ref1" value="${esc(E.refs[1])}" ${final ? 'disabled' : ''} autocomplete="off"></div></div></div>
          <div class="card"><h2>Questions on the form</h2>
            ${yn('officialsOnTime', 'Were the officials on time?')}${yn('ejected', 'Was anyone ejected?')}${yn('injured', 'Was anyone injured?')}
            <div class="note" style="margin-top:4px">Explain a “Yes” on the paper form and report it to the CYO office — no details are kept here.</div></div>
          <div style="display:flex;gap:10px"><button class="ghost" style="flex:1" data-act="print">🖨 Print sheet</button><button class="ghost" style="flex:1" data-act="share">↗ Share summary</button></div>
          ${final ? '' : '<button class="linkbtn" data-act="backToGame" style="align-self:center">Not over yet? Back to the game</button>'}
        </div></div></div>`;
  };
  const playingRosterNot = t => t.roster.filter(p => p.st === 'n').sort(jerseySort);
  draw();
  bind(el, {
    back: () => go(final ? '#/' : `#/game/${g.id}/live`),
    backToGame: () => go(`#/game/${g.id}/live`),
    tab: b => { tab = b.dataset.s; draw(); },
    yn: b => { E[b.dataset.k] = b.dataset.v === '1'; save(); draw(); },
    credit: b => {
      const side = b.dataset.side, pid = b.dataset.id, s = +b.dataset.s;
      const on = !(S.credited[side][pid] && S.credited[side][pid].has(s));
      g.events.push({ id: uid(), t: Date.now(), type: 'credit', side, pid, slot: s, on });
      S = derive(g); save(); draw();
      toast(`${slotLabel(s)} ${on ? 'credited to' : 'taken off'} ${pname(side, pid)}.`);
    },
    input: f => {
      if (f.dataset.g === 'info') { g.info[f.name] = f.value; save(); return; }
      if (f.name === 'ref0') E.refs[0] = f.value; else if (f.name === 'ref1') E.refs[1] = f.value; else if (f.name in E) E[f.name] = f.value;
      save();
    },
    finalize: async () => {
      const missing = [];
      if (E.scoreboardOk !== true) missing.push('the scoreboard check');
      if ([E.officialsOnTime, E.ejected, E.injured].some(v => v === null)) missing.push('the form questions');
      if (missing.length && !(await confirmBox('Finalize anyway?', `Not answered yet: ${missing.join(' and ')}.`, 'Finalize'))) return;
      if (!g.info.finished) g.info.finished = new Date().toTimeString().slice(0, 5);
      g.status = 'final'; save();
      const s = store.settings(); if (E.scorer && !s.scorer) { s.scorer = E.scorer; store.saveSettings(s); }
      toast('Game finalized and saved to season history.');
      renderEnd(el, g, go);
    },
    unlock: async () => {
      if (await confirmBox('Unlock this game?', 'It goes back to “in progress” so you can correct it. Finalize again when done.', 'Unlock')) { g.status = 'live'; save(); renderEnd(el, g, go); }
    },
    print: () => go(`#/game/${g.id}/print`),
    share: () => shareText(`${T('vis').name} at ${T('home').name}`, summaryText(g, S)),
  });
}
