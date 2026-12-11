// The live game: scoreboard, both team panels, scoring, fouls, timeouts, possession,
// substitutions (at the segment horn and mid-segment), the game log and Undo.
import { store } from '../store.js';
import { esc, bind, toast, modal, confirmBox, nowHm } from '../ui.js';
import { jerseySort, slotLabel, periodOf, halfOf, bySlotText, periodLabel } from '../rules.js';
import {
  uid, derive, SIDES, other, pById, playingRoster, participation, freeSub, nextStep, subProblem,
  teamFouls, timeoutsLeft, fouledOut, eligibleBench, REASONS, ftText,
} from '../engine.js';

const ord = n => n + (['th', 'st', 'nd', 'rd'][(n % 100 > 10 && n % 100 < 14) ? 0 : n % 10] || 'th');

export function renderLive(el, g, go) {
  if (g.status === 'setup') return go(`#/game/${g.id}/check`);
  let S = derive(g);
  let sel = null;            // { side, pid }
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
        const sh = e.shots && e.shots.pid ? ` — ${pname(other(e.side), e.shots.pid)} shoots ${e.shots.res.length}: ${e.shots.res.map(m => (m ? 'made' : 'missed')).join(', ')}` : '';
        return `Foul ${pname(e.side, e.pid)} (${tn})${sh}`;
      }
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
      const isSel = sel && sel.side === side && sel.pid === p.id;
      const pts = Object.values(S.pts[side][p.id] || {}).flat().reduce((a, b) => a + b, 0);
      let tag = '';
      if (out) tag = `<span class="need out">${S.dq[side][p.id] ? 'DQ' : 'fouled out'}</span>`;
      else if (!on && info.failed) tag = `<span class="need bad">short ${info.needs}</span>`;
      else if (!on && info.must) tag = `<span class="need must">must play</span>`;
      else if (!on && info.needs) tag = `<span class="need">needs ${info.needs}</span>`;
      else if (on && info.mustSit) tag = `<span class="need must">must sit next</span>`;
      if (info.lateHalf) tag += ' <span class="pill mut" style="padding:0 6px;font-size:10px">late</span>';
      return `<div class="lgrid lrow ${on ? 'on' : 'bench'} ${isSel ? 'sel' : ''} ${out ? 'out' : ''}" data-act="sel" data-side="${side}" data-id="${p.id}">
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
    const sp = sel && P(sel.side, sel.pid);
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
      <div class="actbar">
        <div class="selchip">${sp ? `<b>#${esc(sp.n)} ${esc(sp.nm)}</b><span style="color:${T(sel.side).color};font-weight:700">${esc(T(sel.side).name)}</span>` : '<b style="color:#94a3b8">Tap a player</b><span class="muted">then what happened</span>'}</div>
        <button class="act" data-act="pts" data-v="1" ${sp && !readOnly ? '' : 'disabled'}>+1 <small>FT</small></button>
        <button class="act" data-act="pts" data-v="2" ${sp && !readOnly ? '' : 'disabled'}>+2</button>
        ${g.rules.threePoint ? `<button class="act" data-act="pts" data-v="3" ${sp && !readOnly ? '' : 'disabled'}>+3</button>` : ''}
        <button class="act foul" data-act="foul" ${sp && !readOnly ? '' : 'disabled'}>Foul</button>
        <div class="rt"><div class="last">${esc(last)}</div>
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
    sel = null; draw();
  }
  function openMid(side) {
    ov = { kind: 'mid', side, st: { [side]: { out: [], in: [] } }, reason: null };
    ov.st[side].out = S.court[side].filter(id => fouledOut(g, S, side, id));
    if (ov.st[side].out.length) ov.reason = S.dq[side][ov.st[side].out[0]] ? 'dq' : 'dq';
    else if (sel && sel.side === side && S.court[side].includes(sel.pid)) {
      ov.st[side].out = [sel.pid];
      const f = S.fouls[side][sel.pid] || 0;
      if (f >= 3 && halfOf(S.slot) === 1) ov.reason = 'foul3';
    }
    if (!ov.reason && freeSub(g, S, side)) ov.reason = 'free';
    ov.zoneOf = (s, id) => (S.court[s].includes(id) ? 'out' : 'in');
    sel = null; draw();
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

  function foulSheet() {
    const side = ov.side, shootSide = other(side), t = T(side), st = T(shootSide);
    const f = (S.fouls[side][ov.pid] || 0) + 1, tf = teamFouls(g, S, side).count + 1;
    const bonus = tf >= g.rules.bonusAt;
    const yn = (on, act, label, cls) => `<button class="ftbig ${cls} ${on ? 'on' : ''}" data-act="${act}">${label}</button>`;
    let h = `<div class="ftrow">${yn(ov.shooting === false, 'ftno', 'No — no free throws', 'no')}${yn(ov.shooting === true, 'ftyes', 'Yes — free throws', 'yes')}</div>`;
    if (bonus) h += `<div class="credit">${esc(t.name)} have ${tf} team fouls this ${g.rules.bonusPer === 'half' ? 'half' : 'quarter'}: ${esc(st.name)} shoot 2 on any foul. Choose <b>Yes</b> to record them.</div>`;
    if (ov.shooting) {
      const onCourt = S.court[shootSide].map(id => P(shootSide, id)).filter(Boolean).sort(jerseySort);
      const bench = ov.bench ? playingRoster(st).filter(p => !S.court[shootSide].includes(p.id)).sort(jerseySort) : [];
      const chipOf = p => `<button class="chip ${ov.shooter === p.id ? 'in' : ''}" data-act="shooter" data-id="${p.id}" style="--tc:${st.color}">
        <span class="num">${esc(p.n)}</span><span class="tx"><div class="cn">${esc(p.nm)}</div><div class="cs">${S.court[shootSide].includes(p.id) ? 'on the court' : 'bench'}${ftText(S, shootSide, p.id) ? ' · FT ' + ftText(S, shootSide, p.id) : ''}</div></span></button>`;
      h += `<h3 class="fth">How many shots?</h3><div class="reasons">${[1, 2, 3].map(n => `<button data-act="ftn" data-n="${n}" class="${ov.n === n ? 'on' : ''}">${n} shot${n > 1 ? 's' : ''}</button>`).join('')}</div>
        <div class="note">1 after a made basket (and-one) · 2 on a missed 2-point try or in the bonus · 3 on a missed 3-point try</div>
        <h3 class="fth">Who shoots? <span>${esc(st.name)}</span></h3><div class="chips ftchips">${onCourt.map(chipOf).join('')}${bench.map(chipOf).join('')}</div>
        ${ov.bench ? '' : '<button class="linkish" data-act="ftbench">Shooter not on the court (technical)? Show the bench</button>'}`;
      if (ov.n && ov.shooter) {
        let rows = '';
        for (let i = 0; i < ov.n; i++) {
          const r = ov.res[i];
          rows += `<div class="shot"><span class="sl">Shot ${i + 1}</span>
            <button class="mk ${r === true ? 'on' : ''}" data-act="shot" data-i="${i}" data-m="1">✓ Made</button>
            <button class="ms ${r === false ? 'on' : ''}" data-act="shot" data-i="${i}" data-m="0">✗ Missed</button></div>`;
        }
        h += `<h3 class="fth">Each shot <span>${esc(pname(shootSide, ov.shooter))}</span></h3><div class="shots">${rows}</div>`;
      }
    }
    const done = ov.shooting && ov.n && ov.shooter && ov.res.length === ov.n && ov.res.every(x => x === true || x === false);
    const made = done ? ov.res.filter(Boolean).length : 0;
    const msg = ov.shooting == null ? 'Was it a shooting foul?' : !ov.n ? 'How many shots?' : !ov.shooter ? 'Who shoots?' : !done ? 'Mark each shot made or missed.' : `${made} of ${ov.n} made.`;
    return `<div class="overlay"><div class="sheet" style="width:min(820px,100%)">
      <div class="shd"><h2>Foul — ${esc(pname(side, ov.pid))} (${esc(t.name)})</h2>
        <p>${ord(f)} personal foul · ${esc(t.name)} team foul ${tf} this ${g.rules.bonusPer === 'half' ? 'half' : 'quarter'}. Was it a shooting foul?</p></div>
      <div class="sbody">${h}</div>
      <div class="sfoot"><span class="fmsg">${esc(msg)}</span>
        <button class="ghost" data-act="close">Cancel</button><button class="primary" data-act="ftok" ${done ? '' : 'disabled'}>Record foul and shots</button></div></div></div>`;
  }

  function drawSheet() {
    if (ov.kind === 'foul') return foulSheet();
    if (ov.kind === 'log') {
      const rows = S.annotated.slice().reverse().map((a, idx) => {
        const lastOne = idx === 0;
        const deletable = !['start', 'seg', 'sub'].includes(a.ev.type) || (lastOne && a.ev.type !== 'start');
        return `<div class="logrow"><span class="when">${a.ev.type === 'start' ? 'Q1 · Seg 1' : esc(slotLabel(a.slot))}</span><span class="what">${esc(describe(a))}</span>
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

  // A foul, with the free throws it led to (shots = { pid, res: [made…] } or null).
  function recordFoul(shots) {
    const { side, pid } = ov;
    ov = null;
    add(shots ? { type: 'foul', side, pid, shots } : { type: 'foul', side, pid });
    const f = S.fouls[side][pid], tf = teamFouls(g, S, side);
    const sh = shots ? `; ${pname(other(side), shots.pid)} made ${shots.res.filter(Boolean).length} of ${shots.res.length}` : '';
    last = `Last: foul ${pname(side, pid)} — ${ord(f)} personal, team ${tf.count}${sh}`;
    if (f >= g.rules.foulOut) toast(`${pname(side, pid)} has ${f} fouls — out of the game. Use ⇄ Sub now.`, 3500);
    else if (f === 3 && halfOf(S.slot) === 1) toast(`3rd foul: ${pname(side, pid)} may be replaced now (⇄ Sub now).`, 3200);
    else if (tf.count === g.rules.bonusAt) toast(`${T(side).name}' ${ord(tf.count)} team foul — ${T(other(side)).name} in the bonus (2 shots).`, 3200);
    sel = null; draw();
  }

  // ------------------------------------------------------------ actions
  draw();
  bind(el, {
    sel: b => { if (readOnly) return; const side = b.dataset.side, pid = b.dataset.id; sel = sel && sel.side === side && sel.pid === pid ? null : { side, pid }; draw(); },
    pts: b => {
      if (!sel) return;
      const v = +b.dataset.v, { side, pid } = sel;
      add({ type: 'pts', side, pid, v });
      if (!S.court[side].includes(pid)) toast(`Note: ${pname(side, pid)} is on the bench.`);
      last = `Last: +${v} ${pname(side, pid)} (${T(side).name})`;
      sel = null; draw();
    },
    foul: () => {
      if (!sel) return;
      const { side, pid } = sel;
      const bonus = teamFouls(g, S, side).count + 1 >= g.rules.bonusAt;
      ov = { kind: 'foul', side, pid, shooting: null, n: bonus ? 2 : 0, shooter: null, res: [], bench: false };
      draw();
    },
    ftno: () => recordFoul(null),
    ftyes: () => { ov.shooting = true; draw(); },
    ftn: b => { ov.n = +b.dataset.n; ov.res = ov.res.slice(0, ov.n); draw(); },
    ftbench: () => { ov.bench = true; draw(); },
    shooter: b => { ov.shooter = b.dataset.id; draw(); },
    shot: b => { ov.res[+b.dataset.i] = b.dataset.m === '1'; draw(); },
    ftok: () => recordFoul({ pid: ov.shooter, res: ov.res.slice(0, ov.n) }),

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
      last = `Undid: ${describe(a)}`; sel = null; draw();
    },
    log: () => { ov = { kind: 'log' }; draw(); },
    logdel: async b => {
      const i = g.events.findIndex(e => e.id === b.dataset.id); if (i < 0) return;
      const a = S.annotated[i];
      if (!(await confirmBox('Delete this entry?', describe(a), 'Delete', true))) return;
      g.events.splice(i, 1); S = derive(g); save(); draw();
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
