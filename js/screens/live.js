// The live game: scoreboard, both team panels, scoring, fouls, timeouts, possession,
// substitutions (at the segment horn and mid-segment), the game log and Undo.
import { store } from '../store.js';
import { esc, bind, toast, modal, confirmBox, nowHm } from '../ui.js';
import { jerseySort, slotLabel, periodOf, halfOf, bySlotText, periodLabel } from '../rules.js';
import {
  uid, derive, SIDES, other, pById, playingRoster, participation, freeSub, nextStep, subProblem,
  teamFouls, timeoutsLeft, fouledOut, eligibleBench, REASONS, ftText, ftPending,
} from '../engine.js';

const ord = n => n + (['th', 'st', 'nd', 'rd'][(n % 100 > 10 && n % 100 < 14) ? 0 : n % 10] || 'th');

export function renderLive(el, g, go) {
  if (g.status === 'setup') return go(`#/game/${g.id}/check`);
  let S = derive(g);
  let ftId = null;           // the foul whose free-throw panel is open
  let ftBench = false;       // that panel also lists the shooting team's bench
  let third = null;          // { side, pid }: a 1st-half 3rd foul, so Sub now pre-selects them
  let last = '';
  let ov = null;             // open sheet: { kind: 'seg'|'mid'|'log', … }
  const readOnly = g.status === 'final';

  const T = side => g.teams[side];
  const P = (side, pid) => pById(T(side), pid);
  const pname = (side, pid) => { const p = P(side, pid); return p ? `#${p.n} ${p.nm}` : '?'; };
  const save = () => { g.summaryScore = { home: S.score.home, vis: S.score.vis }; store.saveGame(g); };
  const add = ev => { g.events.push({ id: uid(), t: Date.now(), ...ev }); S = derive(g); save(); };

  // ------------------------------------------------------------ describing events
  function describe(a) {
    const e = a.ev, tn = e.side ? T(e.side).name : '';
    switch (e.type) {
      case 'start': return 'Tip-off — starters on the court';
      case 'seg': return `${slotLabel(a.slot)} began`;
      case 'pts': return `+${e.v}${e.v === 1 ? ' FT' : ''} ${pname(e.side, e.pid)} (${tn})`;
      case 'foul': {
        let sh = '';
        if (e.shots) {
          const who = e.shots.pid ? pname(other(e.side), e.shots.pid) : 'shooter not picked';
          const r = (e.shots.res || []);
          const marks = Array.from({ length: e.shots.n }, (_, i) => (r[i] === true ? 'made' : r[i] === false ? 'missed' : '—')).join(', ');
          sh = ` — free throws: ${who}: ${marks}`;
        }
        return `Foul ${pname(e.side, e.pid)} (${tn})${sh}`;
      }
      case 'ft': return `Free throw ${e.made ? 'made' : 'missed'} ${pname(e.side, e.pid)} (${tn})`;
      case 'to': return `${e.kind === 'F' ? 'Full' : '30-second'} timeout, ${tn}${e.clock ? ' at ' + e.clock : ''}`;
      case 'sub': return `${tn}: out ${e.out.map(id => pname(e.side, id)).join(', ')} → in ${e.in.map(id => pname(e.side, id)).join(', ') || 'nobody'} (${REASONS[e.reason] || e.reason})`;
      case 'poss': return `Alternating possession to ${tn}`;
      case 'arrow': return `Possession arrow set to ${tn}`;
      case 'arrive': return `${pname(e.side, e.pid)} checked in late (${tn})`;
      case 'credit': return `Officials: ${slotLabel(e.slot)} ${e.on ? 'credited to' : 'taken off'} ${pname(e.side, e.pid)}`;
      default: return e.type;
    }
  }

  // ------------------------------------------------------------ pieces
  function segBoxes(side, pid) {
    const cr = S.credited[side][pid], pl = S.played[side][pid];
    let h = '';
    for (let s = 1; s <= 8; s++) {
      let c = '';
      if (cr && cr.has(s)) c = (s === S.slot && S.court[side].includes(pid)) ? 'now' : 'c';
      else if (pl && pl.has(s)) c = 'p';
      h += `<i class="${c}"></i>`; if (s === 4) h += '<b></b>';
    }
    const ot = S.slot > 8 && pl ? [...pl].filter(s => s > 8).length : 0;
    return `<div class="segs">${h}${ot ? `<span style="font-size:10px;font-weight:800;color:var(--ok);margin-left:3px">+OT</span>` : ''}</div>`;
  }
  function foulBoxes(c) {
    let h = ''; for (let i = 1; i <= 5; i++) h += `<i class="${i <= c ? (c >= 5 ? 'f5' : c >= 3 ? 'f3' : 'f') : ''}"></i>`;
    return `<div class="fls">${h}</div>`;
  }
  const pip = (n, max) => { let s = ''; for (let i = 0; i < Math.max(max, n); i++) s += `<i class="${i < n ? '' : 'u'}"></i>`; return s; };

  function sboardTeam(side) {
    const t = T(side), tf = teamFouls(g, S, side), to = timeoutsLeft(g, S, side);
    let boxes = ''; for (let i = 1; i <= 5; i++) boxes += `<i class="${i <= tf.count ? (tf.count >= 5 ? 'f5' : 'f') : ''}"></i>`;
    const fullMax = g.rules.timeouts.F + Math.max(0, S.slot - 8);
    const per = g.rules.bonusPer === 'half' ? (halfOf(S.slot) === 1 ? '1st half' : '2nd half') : periodLabel(periodOf(S.slot));
    return `<div class="sbt ${side === 'vis' ? 'v' : ''}">
      <div class="meta">
        <div class="tn">${side === 'vis' ? '<span class="tag">VISITOR</span>' : ''}<span class="sw" style="--tc:${t.color}"></span>${esc(t.name)}${side === 'home' ? '<span class="tag">HOME</span>' : ''}</div>
        <div class="tfr">Team fouls · ${per} <div class="tfb">${boxes}</div> <span>${tf.count}</span>
          ${tf.bonus ? `<span class="bonus">BONUS — ${esc(T(other(side)).name)} shoots 2</span>` : tf.nextBonus ? '<span class="bonus">next = bonus</span>' : ''}</div>
        <div class="tos"><button class="tob" data-act="to" data-side="${side}" data-kind="F" ${to.F <= 0 || readOnly ? 'disabled' : ''}>Full <span class="pips">${pip(to.F, fullMax)}</span></button>
          <button class="tob" data-act="to" data-side="${side}" data-kind="30" ${to['30'] <= 0 || readOnly ? 'disabled' : ''}>30 s <span class="pips">${pip(to['30'], 2)}</span></button></div>
      </div>
      <div class="score">${S.score[side]}</div></div>`;
  }

  function nextLabel() {
    const n = nextStep(g, S);
    if (n.kind === 'end') return n.tie ? 'End game (tie) ›' : 'End of game ›';
    if (n.overtime) return S.slot === 8 ? 'Tied — overtime ›' : 'Tied — another OT ›';
    if (S.slot === 4) return 'Halftime ›';
    if (S.slot % 2 === 0) return `End of Q${S.slot / 2} ›`;
    return 'Next segment ›';
  }

  function panel(side) {
    const t = T(side);
    const part = participation(g, S, side);
    const list = playingRoster(t).slice().sort(jerseySort);
    const court = S.court[side];
    const row = (p, on) => {
      const info = part.players[p.id] || {};
      const out = fouledOut(g, S, side, p.id);
      const isSel = ov && ov.kind === 'pmenu' && ov.side === side && ov.pid === p.id;
      const pts = Object.values(S.pts[side][p.id] || {}).flat().reduce((a, b) => a + b, 0);
      let tag = '';
      if (out) tag = `<span class="need out">${S.dq[side][p.id] ? 'DQ' : 'fouled out'}</span>`;
      else if (!on && info.failed) tag = `<span class="need bad">short ${info.needs}</span>`;
      else if (!on && info.must) tag = `<span class="need must">must play</span>`;
      else if (!on && info.needs) tag = `<span class="need">needs ${info.needs}</span>`;
      else if (on && info.mustSit) tag = `<span class="need must">must sit next</span>`;
      if (info.lateHalf) tag += ' <span class="pill mut" style="padding:0 6px;font-size:10px">late</span>';
      return `<div class="lgrid lrow ${on ? 'on' : 'bench'} ${isSel ? 'sel' : ''} ${out ? 'out' : ''}" data-act="pmenu" data-side="${side}" data-id="${p.id}">
        <span class="num">${esc(p.n)}</span>
        <span class="pn">${esc(p.nm)}${p.guest ? ' <span class="gtag">G</span>' : ''}${tag}</span>
        ${segBoxes(side, p.id)}${foulBoxes(S.fouls[side][p.id] || 0)}
        <span class="pts">${ftText(S, side, p.id) ? `<small class="ftm">FT ${ftText(S, side, p.id)}</small>` : ''}${pts}</span></div>`;
    };
    return `<div class="panel" style="--tc:${t.color}">
      <div class="phd"><span class="sw"></span><span class="ttl">${esc(t.name)}</span>
        ${readOnly ? '' : `<button class="subbtn" data-act="mid" data-side="${side}">⇄ Sub now</button>`}</div>
      <div class="lgrid lcol"><span>#</span><span>On court</span><span>Segments 1–4 | 5–8</span><span>Fouls</span><span style="text-align:right">Pts</span></div>
      <div class="lrows">
        ${list.filter(p => court.includes(p.id)).map(p => row(p, true)).join('')}
        <div class="lsec">Bench</div>
        ${list.filter(p => !court.includes(p.id)).map(p => row(p, false)).join('')}
      </div></div>`;
  }

  // ------------------------------------------------------------ the screen
  function draw() {
    const diff = Math.abs(S.score.home - S.score.vis);
    const flags = S.flags.length;
    const half = halfOf(S.slot);
    el.innerHTML = `
      <div class="sboard">${sboardTeam('home')}
        <div class="sbc"><div class="sub">${S.slot > 8 ? 'OVERTIME' : `QUARTER ${periodOf(S.slot)} · ${half === 1 ? '1st' : '2nd'} HALF`}${readOnly ? ' · FINAL' : ''}</div>
          <div class="per">${S.slot > 8 ? esc(slotLabel(S.slot)) : `Q${periodOf(S.slot)} · Seg ${((S.slot - 1) % 2) + 1}`}</div>
          ${readOnly ? '<button class="nextseg" data-act="toEnd">Final sheet ›</button>' : `<button class="nextseg" data-act="next">${nextLabel()}</button>`}
          <div style="display:flex;gap:8px;align-items:center"><button class="poss" data-act="poss" ${readOnly ? 'disabled' : ''}>${S.arrow ? `Arrow ▸ ${esc(T(S.arrow).name)}` : 'Set possession arrow'}</button>
          <span class="sub diff ${diff >= g.rules.diff ? 'hot' : ''}">Diff ${diff} / ${g.rules.diff}</span></div></div>
        ${sboardTeam('vis')}</div>
      ${flags ? `<div class="flagbar">ⓘ ${flags} mid-segment substitution${flags === 1 ? '' : 's'} for the officials to confirm the segment credit — settle ${flags === 1 ? 'it' : 'them'} on the end-of-game screen.</div>` : ''}
      ${diff >= g.rules.diff ? `<div class="flagbar" style="background:#fffbeb;border-color:#fde68a;color:#78350f">Lead of ${diff} (≥ ${g.rules.diff}): point-differential rules apply — no fast break, no pressing.${half === 2 ? ' Once both teams have met participation, the clock no longer stops for whistles or free throws.' : ''}</div>` : ''}
      <div class="lmain">${panel('home')}${panel('vis')}</div>
      ${ftPanel()}
      <div class="actbar">
        <div class="selchip">${last ? `<span class="lastln">${esc(last)}</span>` : '<b style="color:#94a3b8">Tap +2, +3 or +Foul</b><span class="muted">or tap a player</span>'}</div>
        <button class="act" data-act="pick" data-v="2" ${readOnly ? 'disabled' : ''}>+2</button>
        ${g.rules.threePoint ? `<button class="act" data-act="pick" data-v="3" ${readOnly ? 'disabled' : ''}>+3</button>` : ''}
        <button class="act foul" data-act="pick" data-v="foul" ${readOnly ? 'disabled' : ''}>+Foul</button>
        <div class="rt">
          <button class="ghost" data-act="undo" ${g.events.length > 1 && !readOnly ? '' : 'disabled'}>↶ Undo</button>
          <button class="ghost" data-act="log">☰ Log</button>
          <button class="ghost" data-act="more">⋯</button></div>
      </div>
      ${ov ? drawSheet() : ''}`;
  }

  // ------------------------------------------------------------ substitution sheets
  function chip(side, p, state, sub, disabled) {
    return `<button class="chip ${state || ''}" data-act="chip" data-side="${side}" data-id="${p.id}" data-zone="${ov.zoneOf(side, p.id)}" ${disabled ? 'disabled' : ''} style="--tc:${T(side).color}">
      ${state === 'out' ? '<span class="badge">OUT</span>' : state === 'in' ? '<span class="badge">IN</span>' : ''}
      <span class="num">${esc(p.n)}</span><span class="tx"><div class="cn">${esc(p.nm)}</div><div class="cs">${sub}</div></span></button>`;
  }
  function zone(kind, sub, inner) {
    const out = kind === 'out';
    return `<div class="zone ${kind}"><div class="zh"><span class="ar">${out ? '↓' : '↑'}</span>
      <span class="zt">${out ? 'GOING OUT' : 'COMING IN'}</span><span class="zs">${sub}</span></div><div class="chips">${inner}</div></div>`;
  }
  function swapLine(side, st) {
    const o = st.out.length, i = st.in.length, n = Math.max(o, i);
    if (!n) return '<div class="swap"><span class="none">No changes — the same players stay on.</span></div>';
    const cell = (k, j) => { const id = st[k][j]; if (id == null) return `<span class="pp empty">${k === 'out' ? 'who goes out?' : 'who comes in?'}</span>`; return `<span class="pp ${k}">${esc(pname(side, id))}</span>`; };
    let rows = ''; for (let j = 0; j < n; j++) rows += `<span class="pair">${cell('out', j)}<span class="to">→</span>${cell('in', j)}</span>`;
    return `<div class="swap"><span class="lb">Swaps</span>${rows}</div>`;
  }
  // Sub-label under each chip: segments, fouls, what the rules need.
  function chipSub(side, p, part, onCourt) {
    const info = part.players[p.id] || {}, f = S.fouls[side][p.id] || 0;
    const bits = [`${info.credits || 0} seg`];
    if (fouledOut(g, S, side, p.id)) return `<span style="color:var(--bad)">${S.dq[side][p.id] ? 'disqualified' : 'fouled out'} — must go out</span>`;
    if (f) bits.push(`<span style="${f >= 3 ? 'color:var(--warn)' : ''}">${f} foul${f === 1 ? '' : 's'}</span>`);
    if (onCourt) { if (info.mustSit) bits.push('<span style="color:var(--bad)">must sit now</span>'); else if (info.notSat && part.sitRule) bits.push("hasn't sat"); }
    else if (info.failed) bits.push(`<span style="color:var(--bad)">can't reach minimum</span>`);
    else if (info.must) bits.push('<span style="color:var(--bad);font-weight:800">must play now</span>');
    else if (info.needs) bits.push(`<span style="color:var(--warn)">needs ${info.needs}</span>`);
    else bits.push('✓ min');
    return bits.join(' · ');
  }

  function openSeg() {
    const n = nextStep(g, S);
    if (n.kind === 'end') {
      confirmBox(n.tie ? 'End the game as a tie?' : 'End of game?', `Final: ${T('vis').name} ${S.score.vis}, ${T('home').name} ${S.score.home}. You can still correct anything on the next screen.`, 'Go to end of game')
        .then(ok => { if (ok) { if (!g.info.finished) g.info.finished = nowHm(); save(); go(`#/game/${g.id}/end`); } });
      return;
    }
    ov = { kind: 'seg', slot: n.slot, overtime: !!n.overtime, st: { home: { out: [], in: [] }, vis: { out: [], in: [] } } };
    // Players who fouled out must come off: pre-select them.
    for (const side of SIDES) ov.st[side].out = S.court[side].filter(id => fouledOut(g, S, side, id));
    ov.zoneOf = (side, id) => (S.court[side].includes(id) ? 'out' : 'in');
    draw();
  }
  function openMid(side) {
    ov = { kind: 'mid', side, st: { [side]: { out: [], in: [] } }, reason: null };
    ov.st[side].out = S.court[side].filter(id => fouledOut(g, S, side, id));
    if (ov.st[side].out.length) ov.reason = S.dq[side][ov.st[side].out[0]] ? 'dq' : 'dq';
    else if (third && third.side === side && S.court[side].includes(third.pid) && halfOf(S.slot) === 1) {
      ov.st[side].out = [third.pid];
      ov.reason = 'foul3';
    }
    if (!ov.reason && freeSub(g, S, side)) ov.reason = 'free';
    ov.zoneOf = (s, id) => (S.court[s].includes(id) ? 'out' : 'in');
    draw();
  }

  function teamColumn(side, mid) {
    const t = T(side), st = ov.st[side];
    const part = participation(g, S, side);
    const onC = playingRoster(t).filter(p => S.court[side].includes(p.id)).sort(jerseySort);
    const bench = playingRoster(t).filter(p => !S.court[side].includes(p.id)).sort(jerseySort);
    const benchOk = new Set(eligibleBench(g, S, side).map(p => p.id));
    const problem = subProblem(g, S, side, st.out, st.in) || (S.court[side].some(id => fouledOut(g, S, side, id) && !st.out.includes(id)) ? 'A player who fouled out must go out.' : '');
    const o = st.out.length, i = st.in.length;
    const pill = !o && !i ? '<span class="pill mut">No changes</span>' : !problem ? `<span class="pill ok">${o} out · ${i} in ✓</span>` : `<span class="pill warn">${esc(problem)}</span>`;
    let info = '';
    if (!mid) {
      // After the planned changes, who still must play / must sit?
      const after = S.court[side].filter(id => !st.out.includes(id)).concat(st.in);
      const mustMissing = part.mustPlay.filter(id => !after.includes(id));
      const mustSitStill = part.mustSit.filter(id => after.includes(id));
      const reqTxt = bySlotText(part.req.by);
      if (part.failed.length) info += `<div class="msg bad">Can't be met any more: ${part.failed.map(id => esc(pname(side, id))).join(', ')}. Tell the officials and the site director.</div>`;
      else if (part.infeasible) info += `<div class="msg bad">Not enough segments left before ${reqTxt} for everyone who still needs one. Tell the coach now.</div>`;
      if (mustMissing.length) info += `<div class="msg w"><b>Must play this segment:</b> ${mustMissing.map(id => esc(pname(side, id))).join(', ')} — otherwise they can't reach the minimum by ${reqTxt}.</div>`;
      if (mustSitStill.length) info += `<div class="msg w"><b>Must sit this segment:</b> ${mustSitStill.map(id => esc(pname(side, id))).join(', ')} (everyone sits at least one${part.sitRule.windows.length > 1 ? ' each half' : ''}).</div>`;
      if (!info) info = part.allMet ? `<div class="msg ok">✓ Every ${esc(t.name)} player has the minimum (${part.n} playing → ${part.req.min} by ${reqTxt}).</div>`
        : `<div class="msg n">${part.short.length} still need a segment · ${part.slotsLeft} segment${part.slotsLeft === 1 ? '' : 's'} left before ${reqTxt}.</div>`;
    }
    return `<div class="steam" style="--tc:${t.color}">
      ${mid ? '' : `<div class="th"><span class="sw"></span><span class="nm">${esc(t.name)}</span>${pill}</div>`}
      ${zone('out', 'on the court now — tap who leaves', onC.map(p => chip(side, p, st.out.includes(p.id) ? 'out' : '', chipSub(side, p, part, true))).join(''))}
      ${zone('in', 'on the bench — tap who goes on', bench.map(p => chip(side, p, st.in.includes(p.id) ? 'in' : '', chipSub(side, p, part, false), !benchOk.has(p.id))).join('') || '<span class="muted">Nobody on the bench.</span>')}
      ${swapLine(side, st)}${info}</div>`;
  }

  // Players to pick from: the court first, the bench when asked for.
  function pickList(side, bench) {
    const court = S.court[side].map(id => P(side, id)).filter(Boolean).sort(jerseySort);
    const rest = bench ? playingRoster(T(side)).filter(p => !S.court[side].includes(p.id)).sort(jerseySort) : [];
    return [...court, ...rest];
  }
  const ptsOf = (side, pid) => Object.values(S.pts[side][pid] || {}).flat().reduce((a, b) => a + b, 0);

  function pickSheet() {
    const foul = ov.v === 'foul';
    const col = side => {
      const t = T(side);
      const chips = pickList(side, ov.bench).map(p => {
        const f = S.fouls[side][p.id] || 0;
        const sub = (S.court[side].includes(p.id) ? 'on the court' : 'bench') + (foul ? ` · ${f} foul${f === 1 ? '' : 's'}` : ` · ${ptsOf(side, p.id)} pts`);
        return `<button class="chip" data-act="pickp" data-side="${side}" data-id="${p.id}" style="--tc:${t.color}"><span class="num">${esc(p.n)}</span><span class="tx"><div class="cn">${esc(p.nm)}</div><div class="cs">${sub}</div></span></button>`;
      }).join('');
      return `<div class="pcol" style="--tc:${t.color}"><div class="pch"><span class="sw"></span>${esc(t.name)}</div><div class="pchips">${chips}</div></div>`;
    };
    return `<div class="overlay"><div class="sheet" style="width:min(940px,100%)">
      <div class="shd"><h2>${foul ? 'Who fouled?' : `Who scored? +${ov.v}`}</h2><p>Tap the player.</p></div>
      <div class="sbody"><div class="pcols">${col('home')}${col('vis')}</div>
        ${ov.bench ? '' : '<button class="linkish" data-act="pickbench">Show the bench too</button>'}</div>
      <div class="sfoot"><span class="fmsg"></span><button class="ghost" data-act="close">Cancel</button></div></div></div>`;
  }

  function playerMenu() {
    const p = P(ov.side, ov.pid), t = T(ov.side), ft = ftText(S, ov.side, ov.pid);
    const head = `${esc(t.name)} · ${ptsOf(ov.side, ov.pid)} pts · ${S.fouls[ov.side][ov.pid] || 0} fouls${ft ? ' · FT ' + ft : ''}`;
    const body = ov.step === 'ft'
      ? `<p class="fth">Free throw — did it go in?</p><div class="ftrow"><button class="ftbig made" data-act="pft" data-m="1">✓ Made</button><button class="ftbig missed" data-act="pft" data-m="0">✗ Missed</button></div>`
      : `<div class="pmenu"><button class="act" data-act="pmpts" data-v="2">+2</button>${g.rules.threePoint ? '<button class="act" data-act="pmpts" data-v="3">+3</button>' : ''}
          <button class="act foul" data-act="pmfoul">+Foul</button><button class="act ft" data-act="pmft">+Free Throw</button></div>`;
    return `<div class="overlay"><div class="sheet" style="width:min(600px,100%)">
      <div class="shd"><h2 style="display:flex;align-items:center;gap:10px"><span class="num" style="--tc:${t.color}">${esc(p.n)}</span>${esc(p.nm)}</h2><p>${head}</p></div>
      <div class="sbody">${body}</div>
      <div class="sfoot"><span class="fmsg"></span>${ov.step === 'ft' ? '<button class="ghost" data-act="pmback">‹ Back</button>' : ''}<button class="ghost" data-act="close">Cancel</button></div></div></div>`;
  }

  function shootSheet() {
    const ev = g.events.find(e => e.id === ov.id);
    if (!ev) return '';
    const side = ev.side, t = T(side), st = T(other(side));
    const f = S.fouls[side][ev.pid] || 0, tf = teamFouls(g, S, side).count, per = g.rules.bonusPer === 'half' ? 'half' : 'quarter';
    const bonus = tf >= g.rules.bonusAt;
    return `<div class="overlay"><div class="sheet" style="width:min(640px,100%)">
      <div class="shd"><h2>Foul on ${esc(pname(side, ev.pid))}</h2><p>Recorded: ${ord(f)} personal · ${esc(t.name)} team foul ${tf} this ${per}.</p></div>
      <div class="sbody"><p class="fth">Shooting foul — free throws?</p>
        <div class="ftrow"><button class="ftbig no" data-act="shootno">No</button><button class="ftbig yes" data-act="shootyes">Yes — free throws</button></div>
        ${bonus ? `<div class="credit">${esc(t.name)} have ${tf} team fouls this ${per}: ${esc(st.name)} shoot 2 on any foul.</div>` : ''}</div></div></div>`;
  }

  // The free-throw panel: docked above the buttons, the game stays usable. Shooter, number
  // of shots and each made/missed can be changed while the shots are taken, and later from
  // the Log.
  const ftEv = () => (ftId ? g.events.find(e => e.id === ftId && e.type === 'foul' && e.shots) : null);
  function ftPanel() {
    const ev = ftEv();
    if (!ev || readOnly) return '';
    const side = other(ev.side), st = T(side), sh = ev.shots;
    const chips = pickList(side, ftBench).map(p => `<button class="fsh ${sh.pid === p.id ? 'on' : ''}" data-act="ftshooter" data-id="${p.id}"><span class="num">${esc(p.n)}</span>${esc(p.nm)}</button>`).join('');
    let shots = '';
    for (let i = 0; i < sh.n; i++) {
      const r = sh.res[i];
      shots += `<span class="fshot"><b>${i + 1}</b><button class="mk ${r === true ? 'on' : ''}" data-act="ftshot" data-i="${i}" data-m="1">✓ Made</button><button class="ms ${r === false ? 'on' : ''}" data-act="ftshot" data-i="${i}" data-m="0">✗ Missed</button></span>`;
    }
    const marked = (sh.res || []).slice(0, sh.n).filter(x => x === true || x === false), made = marked.filter(Boolean).length;
    const status = !sh.pid ? 'Pick who shoots.' : marked.length < sh.n ? `${made} of ${marked.length} made · ${sh.n - marked.length} to go` : `Done: ${made} of ${sh.n} made.`;
    return `<div class="ftpanel" style="--tc:${st.color}">
      <div class="ftph"><b>Free throws</b><span>foul on ${esc(pname(ev.side, ev.pid))} (${esc(T(ev.side).name)})</span><span class="fst ${ftPending(ev) ? '' : 'ok'}">${esc(status)}</span>
        <button class="linkish" data-act="ftnone">Not a shooting foul</button><button class="primary" data-act="ftdone">Done</button></div>
      <div class="ftr"><span class="fl">Who shoots<small>${esc(st.name)}</small></span><div class="fshs">${chips}${ftBench ? '' : '<button class="linkish" data-act="ftbench">Bench…</button>'}</div></div>
      <div class="ftr"><span class="fl">Shots</span><div class="seg3">${[1, 2, 3].map(n => `<button data-act="ftn" data-n="${n}" class="${sh.n === n ? 'on' : ''}">${n}</button>`).join('')}</div><div class="fshots">${shots}</div></div>
    </div>`;
  }

  function drawSheet() {
    if (ov.kind === 'pick') return pickSheet();
    if (ov.kind === 'pmenu') return playerMenu();
    if (ov.kind === 'shoot') return shootSheet();
    if (ov.kind === 'log') {
      const rows = S.annotated.slice().reverse().map((a, idx) => {
        const lastOne = idx === 0;
        const deletable = !['start', 'seg', 'sub'].includes(a.ev.type) || (lastOne && a.ev.type !== 'start');
        return `<div class="logrow"><span class="when">${a.ev.type === 'start' ? 'Q1 · Seg 1' : esc(slotLabel(a.slot))}</span><span class="what">${esc(describe(a))}</span>
          ${a.ev.type === 'foul' && !readOnly ? `<button class="del ftb" data-act="logft" data-id="${a.ev.id}">${a.ev.shots ? 'Free throws' : '+ Free throws'}</button>` : ''}
          ${deletable && !readOnly ? `<button class="del" data-act="logdel" data-id="${a.ev.id}">Delete</button>` : ''}</div>`;
      }).join('');
      return `<div class="overlay"><div class="sheet narrow" style="width:min(760px,100%);height:100%">
        <div class="shd"><h2>Game log</h2><p>Newest first. Delete a wrong entry and everything recalculates. Segment changes and substitutions can only be undone from the top.</p></div>
        <div class="sbody"><div class="loglist">${rows}</div></div>
        <div class="sfoot"><button class="primary" data-act="close">Done</button></div></div></div>`;
    }
    if (ov.kind === 'seg') {
      const ok = SIDES.every(s => !subProblem(g, S, s, ov.st[s].out, ov.st[s].in) && !S.court[s].some(id => fouledOut(g, S, s, id) && !ov.st[s].out.includes(id)));
      const title = ov.overtime ? `${slotLabel(ov.slot)} begins — tied ${S.score.home}–${S.score.vis}`
        : ov.slot === 5 ? 'Halftime — the 2nd half begins with Q3' : ov.slot % 2 === 1 ? `End of Q${(ov.slot - 1) / 2} — Q${(ov.slot + 1) / 2} begins` : `Q${ov.slot / 2}, segment 2 begins`;
      return `<div class="overlay"><div class="sheet">
        <div class="shd"><h2>${esc(title)}</h2>
          <p>Tap who goes <b>out</b> and who comes <b>in</b>. Everyone else stays on the court. No changes for a team? Leave it and tap Confirm.</p></div>
        <div class="sbody"><div class="scols">${teamColumn('home')}${teamColumn('vis')}</div></div>
        <div class="sfoot"><span class="fmsg">${ok ? 'Both teams have a full lineup.' : 'Outs and ins must match for each team.'}</span>
          <button class="ghost" data-act="close">Cancel</button><button class="primary" data-act="segok" ${ok ? '' : 'disabled'}>Confirm — start ${esc(slotLabel(ov.slot))}</button></div></div></div>`;
    }
    // mid-segment
    const side = ov.side, st = ov.st[side], t = T(side);
    const half = halfOf(S.slot), free = freeSub(g, S, side);
    const prob = subProblem(g, S, side, st.out, st.in);
    const ok = !prob && st.out.length > 0 && ov.reason;
    const outP = st.out.length === 1 ? P(side, st.out[0]) : null, inP = st.in.length === 1 ? P(side, st.in[0]) : null;
    const reasons = ['foul3', 'injury', 'tech', 'dq', 'other'];
    let credit = '';
    if (ov.reason === 'foul3' && outP) credit = `<div class="credit"><b>#${esc(outP.n)} ${esc(outP.nm)} keeps the credit for ${esc(slotLabel(S.slot))}.</b> ${inP ? `#${esc(inP.n)} ${esc(inP.nm)} plays the rest of the segment — points and fouls count, but this segment is not marked for them.` : ''}</div>`;
    else if (ov.reason === 'free') credit = `<div class="credit">Free substitution: everyone who plays in this segment is marked for it.</div>`;
    else if (ov.reason && outP) credit = `<div class="credit">The rulebook doesn't say who gets this segment. It stays with the player who left for now and is <b>flagged for the officials to confirm</b> on the end-of-game screen. Points and fouls count as usual.${ov.reason === 'tech' || ov.reason === 'injury' ? ' The player may come back at the next stoppage.' : ''}</div>`;
    if (ov.reason === 'foul3' && outP && (S.fouls[side][outP.id] || 0) < 3) credit += `<div class="msg w">#${esc(outP.n)} has ${S.fouls[side][outP.id] || 0} foul${(S.fouls[side][outP.id] || 0) === 1 ? '' : 's'} — the 3rd-foul substitution needs 3.</div>`;
    return `<div class="overlay"><div class="sheet" style="width:min(1000px,100%)">
      <div class="shd"><h2>Substitution during ${esc(slotLabel(S.slot))} — ${esc(t.name)}</h2>
        <p>Tap who goes <b>out</b>, who comes <b>in</b>, and why. Everyone else stays.${free ? ' This team has free substitution.' : half === 1 ? ' In the 1st half, a change between segment horns needs a reason.' : ''}</p></div>
      <div class="sbody"><div class="scols one">${teamColumn(side, true)}</div>
        <div class="card" style="margin-top:10px"><h2>Reason</h2><div class="reasons">
          ${reasons.map(r => `<button data-act="reason" data-r="${r}" class="${ov.reason === r ? 'on' : ''}" ${r === 'foul3' && half === 2 ? 'disabled' : ''}>${esc(REASONS[r])}</button>`).join('')}
          <button data-act="reason" data-r="free" class="${ov.reason === 'free' ? 'on' : ''}" ${free ? '' : 'disabled'}>${free ? 'Free substitution' : 'Free sub (2nd half) 🔒'}</button></div>
          ${half === 2 && !free ? `<div class="note" style="margin-top:6px">2nd half: a player with 3 fouls finishes the segment; free substitution unlocks once every ${esc(t.name)} player has the minimum.</div>` : ''}
          ${credit}</div></div>
      <div class="sfoot"><span class="fmsg">${prob ? esc(prob) : !st.out.length ? 'Pick who goes out.' : !ov.reason ? 'Pick a reason.' : 'Ready.'}</span>
        <button class="ghost" data-act="close">Cancel</button><button class="primary" data-act="midok" ${ok ? '' : 'disabled'}>Confirm substitution</button></div></div></div>`;
  }

  function scoreFor(side, pid, v) {
    add({ type: 'pts', side, pid, v });
    if (!S.court[side].includes(pid)) toast(`Note: ${pname(side, pid)} is on the bench.`);
    last = `Last: +${v} ${pname(side, pid)} (${T(side).name})`;
    draw();
  }
  // The foul is saved at once; the shooting question follows.
  function foulFor(side, pid) {
    add({ type: 'foul', side, pid });
    const id = g.events[g.events.length - 1].id;
    const f = S.fouls[side][pid], tf = teamFouls(g, S, side);
    last = `Last: foul ${pname(side, pid)} — ${ord(f)} personal, team ${tf.count}`;
    third = f === 3 && halfOf(S.slot) === 1 ? { side, pid } : third;
    if (f >= g.rules.foulOut) toast(`${pname(side, pid)} has ${f} fouls — out of the game. Use ⇄ Sub now.`, 3500);
    else if (f === 3 && halfOf(S.slot) === 1) toast(`3rd foul: ${pname(side, pid)} may be replaced now (⇄ Sub now).`, 3200);
    else if (tf.count === g.rules.bonusAt) toast(`${T(side).name}' ${ord(tf.count)} team foul — ${T(other(side)).name} in the bonus (2 shots).`, 3200);
    ov = { kind: 'shoot', id };
    draw();
  }
  function ftEdit(fn) {
    const ev = ftEv();
    if (!ev) { ftId = null; draw(); return; }
    if (fn(ev.shots) === null) { delete ev.shots; ftId = null; }
    S = derive(g); save();
    if (ev.shots) {
      const r = ev.shots.res.slice(0, ev.shots.n).filter(x => x === true || x === false);
      last = `Free throws: ${ev.shots.pid ? pname(other(ev.side), ev.shots.pid) : 'shooter not picked'} ${r.filter(Boolean).length} of ${r.length} made`;
    } else last = `Foul ${pname(ev.side, ev.pid)}: no free throws`;
    draw();
  }

  // ------------------------------------------------------------ actions
  draw();
  bind(el, {
    pmenu: b => { if (readOnly) return; ov = { kind: 'pmenu', side: b.dataset.side, pid: b.dataset.id, step: 'menu' }; draw(); },
    pmpts: b => { const { side, pid } = ov; ov = null; scoreFor(side, pid, +b.dataset.v); },
    pmfoul: () => { const { side, pid } = ov; ov = null; foulFor(side, pid); },
    pmft: () => { ov.step = 'ft'; draw(); },
    pmback: () => { ov.step = 'menu'; draw(); },
    pft: b => {
      const { side, pid } = ov, made = b.dataset.m === '1';
      ov = null; add({ type: 'ft', side, pid, made });
      last = `Last: free throw ${made ? 'made' : 'missed'}, ${pname(side, pid)}`; draw();
    },
    pick: b => { if (readOnly) return; const v = b.dataset.v; ov = { kind: 'pick', v: v === 'foul' ? 'foul' : +v, bench: false }; draw(); },
    pickbench: () => { ov.bench = true; draw(); },
    pickp: b => { const side = b.dataset.side, pid = b.dataset.id, v = ov.v; ov = null; if (v === 'foul') foulFor(side, pid); else scoreFor(side, pid, v); },
    shootno: () => { ov = null; draw(); },
    shootyes: () => {
      const ev = g.events.find(e => e.id === ov.id);
      ov = null;
      if (ev) { ev.shots = { pid: null, n: 2, res: [] }; S = derive(g); save(); ftId = ev.id; ftBench = false; }
      draw();
    },
    ftshooter: b => ftEdit(sh => { sh.pid = b.dataset.id; }),
    ftn: b => ftEdit(sh => { sh.n = +b.dataset.n; }),
    ftshot: b => ftEdit(sh => { const i = +b.dataset.i, m = b.dataset.m === '1'; sh.res[i] = sh.res[i] === m ? null : m; }),
    ftbench: () => { ftBench = true; draw(); },
    ftnone: () => ftEdit(() => null),
    ftdone: () => { ftId = null; draw(); },
    logft: b => {
      const ev = g.events.find(e => e.id === b.dataset.id);
      if (!ev) return;
      if (!ev.shots) { ev.shots = { pid: null, n: 2, res: [] }; S = derive(g); save(); }
      ftId = ev.id; ftBench = false; ov = null; draw();
    },
    to: async b => {
      const side = b.dataset.side, kind = b.dataset.kind;
      const r = await modal({ title: `${kind === 'F' ? 'Full (60 s)' : '30-second'} timeout — ${T(side).name}`,
        body: `<p class="muted">${periodLabel(periodOf(S.slot))}. The form also asks for the game-clock time; leave it blank if you don't have it.</p><div class="field"><label>Clock time (optional)</label><input name="clock" placeholder="e.g. 2:10" inputmode="decimal" autocomplete="off"></div>`,
        buttons: [{ label: 'Cancel', value: false }, { label: 'Record timeout', value: true, primary: true }] });
      if (!r.value) return;
      add({ type: 'to', side, kind, clock: (r.values.clock || '').trim() });
      last = `Last: ${kind === 'F' ? 'full' : '30-second'} timeout, ${T(side).name}`; draw();
    },
    poss: async () => {
      if (!S.arrow) {
        const r = await modal({ title: 'Possession arrow', body: '<p>Which team gets the next alternating possession (usually the team that lost the opening tip)?</p>',
          buttons: [{ label: 'Cancel', value: false }, { label: T('vis').name, value: 'vis', primary: true }, { label: T('home').name, value: 'home', primary: true }] });
        if (r.value) { add({ type: 'arrow', side: r.value }); last = `Arrow set to ${T(r.value).name}`; draw(); }
        return;
      }
      const r = await modal({ title: 'Alternating possession', body: `<p>Give the ball to <b>${esc(T(S.arrow).name)}</b>? The arrow then points to ${esc(T(other(S.arrow)).name)}, and it's recorded in the form's possession boxes.</p>`,
        buttons: [{ label: 'Cancel', value: false }, { label: 'Point the arrow the other way', value: 'flip' }, { label: `Possession to ${T(S.arrow).name}`, value: 'poss', primary: true }] });
      if (r.value === 'poss') { const s = S.arrow; add({ type: 'poss', side: s }); last = `Possession to ${T(s).name}`; }
      if (r.value === 'flip') add({ type: 'arrow', side: other(S.arrow) });
      draw();
    },
    next: () => openSeg(),
    toEnd: () => go(`#/game/${g.id}/end`),
    mid: b => openMid(b.dataset.side),
    chip: b => {
      const side = b.dataset.side, id = b.dataset.id, z = b.dataset.zone, arr = ov.st[side][z];
      const i = arr.indexOf(id); if (i >= 0) arr.splice(i, 1); else arr.push(id);
      if (ov.kind === 'mid' && z === 'out' && !ov.reason) {
        if ((S.fouls[side][id] || 0) >= 3 && halfOf(S.slot) === 1) ov.reason = 'foul3';
      }
      draw();
    },
    reason: b => { ov.reason = b.dataset.r; draw(); },
    close: () => { ov = null; draw(); },
    segok: () => {
      const lineups = {};
      for (const s of SIDES) lineups[s] = S.court[s].filter(id => !ov.st[s].out.includes(id)).concat(ov.st[s].in);
      const label = slotLabel(ov.slot);
      ov = null; add({ type: 'seg', lineups }); last = `${label} started`; draw();
    },
    midok: () => {
      const side = ov.side, st = ov.st[side];
      add({ type: 'sub', side, out: [...st.out], in: [...st.in], reason: ov.reason });
      last = `Sub ${T(side).name}: ${st.out.map(id => pname(side, id)).join(', ')} out`;
      ov = null; draw();
    },
    undo: () => {
      if (g.events.length <= 1) return;
      const a = S.annotated[S.annotated.length - 1];
      g.events.pop(); S = derive(g); save();
      if (ftId && !ftEv()) ftId = null;
      last = `Undid: ${describe(a)}`; draw();
    },
    log: () => { ov = { kind: 'log' }; draw(); },
    logdel: async b => {
      const i = g.events.findIndex(e => e.id === b.dataset.id); if (i < 0) return;
      const a = S.annotated[i];
      if (!(await confirmBox('Delete this entry?', describe(a), 'Delete', true))) return;
      g.events.splice(i, 1); S = derive(g); save();
      if (ftId && !ftEv()) ftId = null;
      draw();
    },
    more: async () => {
      const r = await modal({ title: 'Game', body: `<p class="muted">${esc(T('vis').name)} at ${esc(T('home').name)} · ${esc(g.rules.label)}</p>`,
        buttons: [{ label: 'Home', value: 'home' }, { label: 'Roster / late arrival', value: 'roster' }, { label: 'End the game now', value: 'end', danger: true }, { label: 'Close', value: false, primary: true }] });
      if (r.value === 'home') go('#/');
      if (r.value === 'roster') go(`#/game/${g.id}/check`);
      if (r.value === 'end' && await confirmBox('End the game now?', 'Use this if the game is stopped early. You can still correct the sheet afterwards.', 'End game', true)) {
        if (!g.info.finished) g.info.finished = nowHm(); save(); go(`#/game/${g.id}/end`);
      }
    },
  });
}
