// The printout: the game drawn onto the layout of the official CYO basketball scoresheet
// (landscape 17 × 11). Everything the app fills in is blue, like ink on the paper form.
import { store, DEMO } from './store.js';
import { esc, bind, fmtTime, toast } from './ui.js';
import { jerseySort } from './rules.js';
import { derive, playingRoster } from './engine.js';

export function renderPrint(el, g, go) {
  const settings = store.settings();
  let paper = settings.paper || 'letter';
  el.innerHTML = `<div class="ptools"><button class="back" data-act="back">‹ Back</button><div style="flex:1"></div>
      <span class="muted" style="font-size:14px">Paper</span>
      <div class="seg"><button data-act="paper" data-v="letter">Letter</button><button data-act="paper" data-v="tabloid">11 × 17</button></div>
      <button class="primary" data-act="print">🖨 Print or save as PDF</button></div>
    <div class="pwrap"><div class="pscale"><div id="paper">${paperHtml(g, derive(g))}</div></div></div>`;
  const style = document.getElementById('pagesize') || Object.assign(document.head.appendChild(document.createElement('style')), { id: 'pagesize' });
  const fit = () => {
    el.querySelectorAll('.seg button').forEach(b => b.classList.toggle('on', b.dataset.v === paper));
    style.textContent = paper === 'letter'
      ? '@page{size:11in 8.5in;margin:.25in} @media print{.pscale{zoom:.59 !important}}'
      : '@page{size:17in 11in;margin:.25in} @media print{.pscale{zoom:.91 !important}}';
    const w = el.querySelector('.pwrap').clientWidth - 32;
    el.querySelector('.pscale').style.zoom = Math.min(1, w / 1700);
  };
  fit();
  window.addEventListener('resize', fit);
  bind(el, {
    back: () => { window.removeEventListener('resize', fit); go(`#/game/${g.id}/end`); },
    paper: b => { paper = b.dataset.v; settings.paper = paper; store.saveSettings(settings); fit(); },
    print: () => (DEMO ? toast('In the demo this stops here. On the iPad it opens the print dialog (print, or save as PDF).') : window.print()),
  });
}

export function paperHtml(g, S) {
  let h = '';
  const B = (x, y, w, hh, st) => { h += `<div class="b" style="left:${x}px;top:${y}px;width:${w}px;height:${hh}px;${st || ''}"></div>`; };
  const T = (x, y, txt, st) => { h += `<div class="t" style="left:${x}px;top:${y}px;${st || ''}">${txt}</div>`; };
  const F = (x, y, txt, st) => { h += `<div class="f" style="left:${x}px;top:${y}px;${st || ''}">${txt}</div>`; };
  const SL = (x, y, w, hh) => { h += `<svg class="x" style="left:${x}px;top:${y}px" width="${w}" height="${hh}"><line x1="2" y1="${hh - 2}" x2="${w - 2}" y2="2" stroke="#1e40af" stroke-width="2"/></svg>`; };
  const X = (x, y, w, hh) => { h += `<svg class="x" style="left:${x}px;top:${y}px" width="${w}" height="${hh}"><line x1="2" y1="${hh - 2}" x2="${w - 2}" y2="2" stroke="#1e40af" stroke-width="2"/><line x1="2" y1="2" x2="${w - 2}" y2="${hh - 2}" stroke="#1e40af" stroke-width="2"/></svg>`; };
  const CIRC = (x, y, w, hh) => { h += `<svg class="x" style="left:${x}px;top:${y}px" width="${w}" height="${hh}"><ellipse cx="${w / 2}" cy="${hh / 2}" rx="${w / 2 - 1}" ry="${hh / 2 - 1}" fill="none" stroke="#1e40af" stroke-width="2"/></svg>`; };
  const ring = (txt, on) => (on ? `<span class="ring">${txt}</span>` : txt);
  const info = g.info, E = g.end || {};
  const date = info.date ? info.date.split('-').map(Number) : null;
  const sumP = (side, pid) => Object.values(S.pts[side][pid] || {}).flat().reduce((a, b) => a + b, 0);
  const otTotal = side => Object.entries(S.qScore[side]).filter(([p]) => +p > 4).reduce((a, [, v]) => a + v, 0);

  T(0, 16, 'BASKETBALL&nbsp;&nbsp;SCORESHEET', 'width:1700px;text-align:center;font-size:24px;font-weight:900;letter-spacing:4px');
  // header left
  B(35, 55, 686, 66); B(35, 55, 686, 35, 'border-width:0 0 1.3px 0');
  T(40, 68, 'Date:', 'font-size:17px'); if (date) F(90, 66, `${date[1]}/${date[2]}/${date[0]}`, 'font-size:16px');
  T(218, 68, 'Location:', 'font-size:17px'); F(300, 66, esc(info.location), 'font-size:16px;max-width:150px;overflow:hidden');
  T(457, 68, 'Conference:', 'font-size:17px'); F(560, 66, esc(info.conference), 'font-size:16px');
  B(216, 55, 0, 35, 'border-width:0 0 0 1.3px'); B(455, 55, 0, 35, 'border-width:0 0 0 1.3px');
  T(48, 98, `${ring('BOYS', info.gender !== 'G')} &nbsp;&nbsp;${ring('GIRLS', info.gender === 'G')}`, 'font-size:13px');
  B(150, 90, 0, 31, 'border-width:0 0 0 1.3px');
  const gr = g.rules.grade;
  T(156, 92, `Level of Play: &nbsp;&nbsp;1) ${ring('8th', gr === 8)} &nbsp;&nbsp;2) ${ring('7th', gr === 7)} &nbsp;&nbsp;3) ${ring('6th', gr === 6)} &nbsp;&nbsp;4) ${ring('5th', gr === 5)} &nbsp;&nbsp;5) 4th &nbsp;&nbsp;6) 3rd<br><span style="padding-left:94px">7) 12th &nbsp;&nbsp;8) 10th</span>`);
  T(748, 62, '<div style="width:200px;height:52px;display:flex;align-items:center;justify-content:center;font-family:Georgia,serif;font-style:italic;font-weight:700;font-size:20px">CYO Athletics</div>');
  // header right
  B(975, 55, 686, 66); B(975, 55, 686, 35, 'border-width:0 0 1.3px 0');
  [[980, 'Scheduled<br>Game Start:', info.time], [1120, 'Actual Time<br>Game Started:', info.actualStart], [1270, 'Actual Time<br>Game Finished:', info.finished], [1428, 'Site Director<br>Signature', '']]
    .forEach(([x, l, v], i) => { if (i) B(x - 3, 55, 0, 35, 'border-width:0 0 0 1.3px'); T(x, 58, l, 'font-size:11px'); if (v) F(x + 76, 68, esc(fmtTime(v)), 'font-size:13px'); });
  T(1012, 92, 'POSSESSION', 'font-size:13px'); T(983, 106, '(use H or V to indicate Possession', 'font-size:8px');
  for (let i = 0; i < 22; i++) { B(1134 + i * 24.3, 90, 24.3, 31, 'border-width:0 0 0 1.3px'); if (S.poss[i]) F(1140 + i * 24.3, 98, S.poss[i] === 'home' ? 'H' : 'V', 'font-size:14px'); }

  // running score columns
  const runCol = (x, side, label) => {
    B(x, 120, 66, 840); T(x, 123, `Running<br>Score<br>${label}`, 'width:66px;text-align:center;font-size:12px');
    B(x, 168, 66, 0, 'border-width:1.3px 0 0 0');
    const fin = S.score[side];
    for (let i = 0; i < 46; i++) {
      const y = 172 + i * 15.6;
      [[i + 1, x + 6], [i + 47, x + 38]].forEach(([n, xx]) => { T(xx, y, n, 'font-size:12px;width:22px;text-align:right'); if (n <= fin) SL(xx + 2, y - 1, 22, 15); if (n === fin) CIRC(xx - 2, y - 3, 30, 19); });
    }
    B(x, 890, 66, 70, 'border-width:1.3px 0 0 0'); T(x, 898, 'FINAL<br>SCORE', 'width:66px;text-align:center;font-size:13px');
    F(x, 930, fin, 'width:66px;text-align:center;font-size:20px');
    if (fin > 92) F(x, 875, `(${fin})`, 'width:66px;text-align:center;font-size:12px');
  };
  runCol(778, 'home', 'HOME'); runCol(848, 'vis', 'VISITOR');

  // team blocks
  const team = (x0, side) => {
    const t = g.teams[side], isHome = side === 'home';
    B(x0, 120, 738, 840);
    T(x0 + 4, 134, (isHome ? 'HOME' : 'VISITING') + '<br>TEAM:', 'font-size:17px'); F(x0 + 70, 148, esc(t.name), 'font-size:17px;max-width:265px;overflow:hidden');
    B(x0 + 340, 120, 0, 48, 'border-width:0 0 0 1.3px'); T(x0 + 348, 132, 'Coaches<br>Name:', 'font-size:15px'); F(x0 + 410, 148, esc(t.coach), 'font-size:14px;max-width:125px;overflow:hidden');
    B(x0 + 540, 120, 198, 48, 'border-width:0 0 0 1.3px'); B(x0 + 540, 144, 198, 0, 'border-width:1.3px 0 0 0');
    T(x0 + 546, 126, 'Final Score:'); F(x0 + 630, 124, S.score[side], 'font-size:14px'); T(x0 + 546, 150, 'Uniform Color:'); F(x0 + 640, 148, esc(t.uniform), 'font-size:13px');
    B(x0, 168, 738, 0, 'border-width:1.3px 0 0 0');
    T(x0 + 10, 174, 'Please list players in numerical<br>&nbsp;&nbsp;order by uniform number', 'font-size:10.5px;width:190px;text-align:center');
    T(x0 + 20, 205, 'Print Players<br>First and Last Name', 'font-size:10.5px;text-align:center;width:130px'); T(x0 + 152, 205, 'Uniform<br>Number', 'font-size:10.5px;text-align:center;width:55px');
    const sx = x0 + 208, fx = x0 + 320, qx = x0 + 390;
    B(sx, 168, 106, 566, 'border-width:0 1.3px 0 1.3px'); T(sx, 172, 'Segments of<br>Participation', 'width:106px;text-align:center;font-size:11px');
    T(sx, 203, 'First<br>Half', 'width:53px;text-align:center;font-size:11px'); T(sx + 53, 203, 'Second<br>Half', 'width:53px;text-align:center;font-size:11px');
    B(fx, 168, 66, 566, 'border-width:0 1.3px 0 1.3px'); T(fx, 183, 'Personal<br>Fouls', 'width:66px;text-align:center;font-size:11px');
    B(qx, 168, 348, 566, 'border-width:0 0 0 1.3px');
    T(qx, 180, 'First Half', 'width:140px;text-align:center;font-size:11px'); T(qx + 140, 180, 'Second Half', 'width:140px;text-align:center;font-size:11px'); T(qx + 280, 190, 'OT', 'width:68px;text-align:center;font-size:11px');
    ['1st Qtr.', '2nd Qtr.', '3rd Qtr.', '4th Qtr.'].forEach((l, i) => T(qx + i * 70, 210, l, 'width:70px;text-align:center;font-size:11px'));
    B(qx, 198, 280, 0, 'border-width:1.3px 0 0 0');
    for (let i = 1; i <= 4; i++) B(qx + i * 70, i === 2 || i === 4 ? 168 : 198, 0, i === 2 || i === 4 ? 566 : 536, 'border-width:0 0 0 1.3px');
    B(x0 + 208, 232, 530, 0, 'border-width:1.3px 0 0 0');
    const play = playingRoster(t);
    const regs = play.filter(p => !p.guest).sort(jerseySort), gs = play.filter(p => p.guest).sort(jerseySort);
    const slots = []; for (let i = 0; i < 13; i++) slots.push(regs[i] || null); for (let i = 0; i < 3; i++) slots.push(gs[i] || null);
    slots.forEach((p, i) => {
      const y = 232 + i * 31;
      B(x0 + 8, y + 27, 140, 0, 'border-width:1.3px 0 0 0;border-color:#555'); B(x0 + 155, y + 27, 45, 0, 'border-width:1.3px 0 0 0;border-color:#555');
      B(qx, y + 31, 348, 0, 'border-width:1px 0 0 0;border-color:#888');
      const cr = p && S.credited[side][p.id];
      for (let s = 0; s < 8; s++) { const bx = sx + 4 + s * 12.4; B(bx, y + 5, 12.4, 21, 'border-width:1px;border-color:#555'); T(bx + 3, y + 9, s + 1, 'font-size:10px'); if (cr && cr.has(s + 1)) X(bx, y + 5, 12.4, 21); }
      const fc = p ? (S.fouls[side][p.id] || 0) : 0;
      for (let s = 0; s < 5; s++) { const bx = fx + 4 + s * 11.6; B(bx, y + 5, 11.6, 21, 'border-width:1px;border-color:#555'); T(bx + 3, y + 9, s + 1, 'font-size:10px'); if (s < fc) SL(bx, y + 5, 11.6, 21); }
      if (p) {
        F(x0 + 10, y + 8, esc(p.nm), 'font-size:14px;max-width:140px;overflow:hidden'); F(x0 + 160, y + 8, esc(p.n), 'font-size:14px;width:36px;text-align:center');
        const byP = S.pts[side][p.id] || {};
        for (let q = 1; q <= 4; q++) if (byP[q] && byP[q].length) F(qx + (q - 1) * 70 + 5, y + 8, byP[q].join(' '), 'font-size:14px;letter-spacing:1px;max-width:62px;overflow:hidden');
        const ot = Object.entries(byP).filter(([k]) => +k > 4).flatMap(([, v]) => v);
        if (ot.length) F(qx + 285, y + 8, ot.join(' '), 'font-size:14px;letter-spacing:1px;max-width:60px;overflow:hidden');
      }
      if (i === 13) T(x0 + 4, y - 12, 'Guest Players', 'font-size:13px');
    });
    if (regs.length > 13 || gs.length > 3) F(x0 + 10, 718, `+ ${Math.max(0, regs.length - 13) + Math.max(0, gs.length - 3)} more player(s) not shown — see the app`, 'font-size:11px');
    // unable to participate
    T(x0 + 20, 740, 'Players unable to participate', 'font-size:13px'); T(x0 + 350, 740, 'Reason player is unable to play in this game', 'font-size:13px');
    for (let i = 0; i < 3; i++) { const y = 775 + i * 22; B(x0 + 4, y, 140, 0, 'border-width:1.3px 0 0 0'); B(x0 + 155, y, 45, 0, 'border-width:1.3px 0 0 0'); B(x0 + 208, y, 525, 0, 'border-width:1.3px 0 0 0'); }
    t.roster.filter(p => p.st === 'n').sort(jerseySort).slice(0, 3).forEach((p, i) => { F(x0 + 10, 758 + i * 22, esc(p.nm), 'font-size:13px'); F(x0 + 160, 758 + i * 22, esc(p.n), 'font-size:13px'); F(x0 + 215, 758 + i * 22, esc(p.why), 'font-size:13px'); });
    // bottom: timeouts / team fouls / score by quarters
    B(x0, 833, 738, 127, 'border-width:1.3px 0 0 0');
    B(x0 + 303, 833, 0, 127, 'border-width:0 0 0 1.3px'); B(x0 + 520, 833, 0, 127, 'border-width:0 0 0 1.3px');
    T(x0, 838, 'TIME OUTS', 'width:303px;text-align:center;font-size:14px;font-weight:700;letter-spacing:1px');
    B(x0, 856, 738, 0, 'border-width:1.3px 0 0 0');
    const tk = ['F', 'F', 'F', '30', '30'], usedAt = {};
    let fI = 0, tI = 3; const extra = [];
    for (const u of S.tos[side]) { if (u.kind === 'F') { if (fI < 3) usedAt[fI++] = u; else extra.push(u); } else if (tI < 5) usedAt[tI++] = u; }
    const qName = p => (p <= 4 ? `Q${p}` : 'OT');
    tk.forEach((k, i) => {
      const cx = x0 + 84 + i * 48;
      T(cx, 862, k, `width:24px;height:20px;border:1.3px solid #111;${k === '30' ? 'border-radius:50%' : 'border-radius:3px'};text-align:center;font-size:12px;font-weight:700;line-height:20px`);
      if (usedAt[i]) { SL(cx - 2, 860, 28, 24); F(cx - 2, 893, qName(usedAt[i].period), 'font-size:12px'); if (usedAt[i].clock) F(cx - 6, 915, esc(usedAt[i].clock), 'font-size:12px'); }
      B(cx - 8, 906, 40, 0, 'border-width:1px 0 0 0'); B(cx - 8, 928, 40, 0, 'border-width:1px 0 0 0'); B(cx - 8, 950, 40, 0, 'border-width:1px 0 0 0');
    });
    if (extra.length) F(x0 + 8, 952, `+ OT full: ${extra.map(u => esc(u.clock || qName(u.period))).join(', ')}`, 'font-size:10px');
    T(x0 + 8, 893, 'Quarter', 'font-size:13px'); T(x0 + 8, 915, 'Time', 'font-size:13px'); T(x0 + 8, 937, 'Player', 'font-size:13px');
    T(x0 + 303, 838, 'TEAM FOULS', 'width:217px;text-align:center;font-size:14px;font-weight:700;letter-spacing:1px');
    T(x0 + 303, 862, 'First Half', 'width:108px;text-align:center;font-size:12px;font-weight:700'); T(x0 + 411, 862, 'Second Half', 'width:108px;text-align:center;font-size:12px;font-weight:700');
    B(x0 + 303, 882, 217, 0, 'border-width:1.3px 0 0 0');
    const fl = S.foulList[side], tf1 = fl.filter(f => f.period <= 2).length, tf2 = fl.filter(f => f.period > 2).length;
    for (let half = 0; half < 2; half++) for (let i = 0; i < 10; i++) {
      const bx = x0 + 303 + half * 108 + (i % 5) * 21.6, by = 882 + (i < 5 ? 0 : 39); B(bx, by, 21.6, 39, 'border-width:0 1px 1px 0');
      T(bx, by + 12, i + 1, 'width:21.6px;text-align:center;font-size:12px;font-weight:700'); if (i < (half ? tf2 : tf1)) SL(bx, by, 21.6, 39);
    }
    T(x0 + 520, 838, 'Score by Quarters', 'width:218px;text-align:center;font-size:14px;font-weight:700;letter-spacing:1px');
    const hasOT = S.slot > 8;
    ['1', '2', '3', '4', 'OT'].forEach((l, i) => {
      T(x0 + 520 + i * 43.6, 862, l, 'width:43.6px;text-align:center;font-size:13px;font-weight:700'); B(x0 + 520 + i * 43.6, 856, 0, 104, 'border-width:0 0 0 1px');
      const v = i < 4 ? (S.qScore[side][i + 1] || 0) : hasOT ? otTotal(side) : '';
      F(x0 + 520 + i * 43.6, 910, v, 'width:43.6px;text-align:center;font-size:17px');
    });
    B(x0 + 520, 882, 218, 0, 'border-width:1.3px 0 0 0');
  };
  team(35, 'home'); team(922, 'vis');

  // footer
  B(35, 965, 462, 100); T(39, 976, '<b><u>PLEASE PRINT</u></b>', 'font-size:14px');
  [['Referee:', 268, 995, E.refs?.[0]], ['Scorer:', 39, 1022, E.scorer], ['Referee:', 268, 1022, E.refs?.[1]], ['Timer:', 39, 1048, E.timer], ['Referee:', 268, 1048, '']]
    .forEach(([l, x, y, v]) => { T(x, y - 6, l, 'font-size:14px'); B(x + 56, y + 8, 160, 0, 'border-width:1.3px 0 0 0'); if (v) F(x + 62, y - 8, esc(v), 'font-size:13px;max-width:150px;overflow:hidden'); });
  B(497, 965, 1078, 55);
  const yn = (v, yes) => (yes ? ring('YES', v === true) : ring('NO', v === false));
  T(502, 971, `Were the officials on time &nbsp;&nbsp;${yn(E.officialsOnTime, 1)} &nbsp;&nbsp;&nbsp;${yn(E.officialsOnTime, 0)} &nbsp;&nbsp;&nbsp;If “NO” please explain`, 'font-size:13.5px');
  T(502, 989, `Was anyone ejected during the game? &nbsp;&nbsp;${yn(E.ejected, 1)} &nbsp;&nbsp;&nbsp;${yn(E.ejected, 0)} &nbsp;&nbsp;&nbsp;Was anyone injured during the game? &nbsp;&nbsp;${yn(E.injured, 1)} &nbsp;&nbsp;&nbsp;${yn(E.injured, 0)} &nbsp;&nbsp;&nbsp;Please explain any “YES” answers`, 'font-size:13.5px');
  T(502, 1023, 'Please report them to the CYO Commissioner/Office immediately.', 'font-size:13.5px');
  if (E.issue) F(502, 1042, 'Participation issue: ' + esc(E.issue), 'font-size:12px;max-width:1060px;overflow:hidden;white-space:nowrap;text-overflow:ellipsis');
  T(35, 1072, 'White, CYO COPY — Yellow, HOME COPY — Pink, VISITING COPY', 'font-size:12px');
  T(1250, 1072, `<span style="color:#1e40af">Blue = filled in by the Score Sheet app${g.status === 'final' ? '' : ' · game not finalized'}</span>`, 'font-size:12px');
  return h;
}
