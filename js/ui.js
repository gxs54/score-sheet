// Small DOM helpers shared by the screens.

export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

// One click handler per screen: any element with data-act="name" calls handlers.name(el, event).
export function bind(root, handlers) {
  root.onclick = e => {
    const el = e.target.closest('[data-act]');
    if (!el || !root.contains(el) || el.disabled) return;
    const fn = handlers[el.dataset.act];
    if (fn) { e.preventDefault(); fn(el, e); }
  };
  root.oninput = e => { const fn = handlers.input; if (fn) fn(e.target, e); };
  root.onchange = e => { const fn = handlers.change; if (fn) fn(e.target, e); };
}

let toastTimer;
export function toast(msg, ms = 2200) {
  let el = $('.toast');
  if (!el) { el = document.createElement('div'); el.className = 'toast'; document.body.appendChild(el); }
  el.textContent = msg; el.style.display = 'block';
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { el.style.display = 'none'; }, ms);
}

// A simple modal: returns a promise of the clicked button's value plus any form values.
export function modal({ title, body = '', buttons = [{ label: 'OK', value: true, primary: true }], narrow = true }) {
  return new Promise(resolve => {
    const ov = document.createElement('div');
    ov.className = 'overlay modal';
    ov.innerHTML = `<div class="sheet ${narrow ? 'narrow' : ''}">
      <div class="shd"><h2>${esc(title)}</h2></div>
      <div class="sbody">${body}</div>
      <div class="sfoot">${buttons.map((b, i) => `<button data-i="${i}" class="${b.primary ? 'primary' : b.danger ? 'danger' : 'ghost'}">${esc(b.label)}</button>`).join('')}</div></div>`;
    document.body.appendChild(ov);
    const first = ov.querySelector('input,textarea'); if (first) setTimeout(() => first.focus(), 50);
    ov.onclick = e => {
      const b = e.target.closest('[data-i]'); if (!b) return;
      const values = {}; ov.querySelectorAll('[name]').forEach(f => { values[f.name] = f.value; });
      ov.remove();
      resolve({ value: buttons[+b.dataset.i].value, values });
    };
  });
}

export async function confirmBox(title, text, okLabel = 'OK', danger = false) {
  const r = await modal({ title, body: `<p>${esc(text)}</p>`, buttons: [{ label: 'Cancel', value: false }, { label: okLabel, value: true, primary: !danger, danger }] });
  return r.value;
}

export const fmtDate = iso => {
  if (!iso) return '';
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
};
export const todayIso = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
export const nowHm = () => { const d = new Date(); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
export const fmtTime = hm => {
  if (!hm) return '';
  const [h, m] = hm.split(':').map(Number); if (isNaN(h)) return hm;
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
};

export const COLORS = ['#1d4ed8', '#dc2626', '#15803d', '#7c3aed', '#ea580c', '#ca8a04', '#1e3a8a', '#9f1239', '#0f766e', '#111827', '#0284c7', '#64748b'];

// Share text (or a file) with the iPad share sheet; fall back to the clipboard / a download.
export async function shareText(title, text) {
  if (navigator.share) { try { await navigator.share({ title, text }); return 'shared'; } catch (e) { if (e && e.name === 'AbortError') return 'cancelled'; } }
  try { await navigator.clipboard.writeText(text); toast('Summary copied — paste it into a text or email.'); return 'copied'; } catch { /* fall through */ }
  return 'failed';
}
export async function shareFile(name, text, type = 'application/json') {
  const file = new File([text], name, { type });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file], title: name }); return 'shared'; } catch (e) { if (e && e.name === 'AbortError') return 'cancelled'; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file); a.download = name; document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  return 'downloaded';
}
