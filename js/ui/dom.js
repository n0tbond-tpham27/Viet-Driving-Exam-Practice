// Tiny DOM helpers and icons for the UI. No state.
export function h(tag, attrs, ...kids) {
  const [t, ...cls] = tag.split('.');
  const el = document.createElement(t || 'div');
  if (cls.length) el.className = cls.join(' ');
  if (attrs && (attrs.nodeType || typeof attrs !== 'object' || Array.isArray(attrs))) { kids.unshift(attrs); attrs = null; }
  for (const k in attrs || {}) {
    const v = attrs[k];
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el[k] = v;
    else if (k === 'class') el.className += ' ' + v;
    else if (k in el && typeof v !== 'string') el[k] = v;
    else el.setAttribute(k, v);
  }
  for (const c of kids.flat(9)) if (c != null && c !== false) el.append(c.nodeType ? c : String(c));
  return el;
}
const P = {
  left: 'M11 4 3 12l8 8v-5h10V9H11z', right: 'M13 4l8 8-8 8v-5H3V9h10z',
  through: 'M12 3l8 8h-5v10H9V11H4z', uturn: 'M7 21V10a6 6 0 0 1 12 0v3h3l-5 7-5-7h3v-3a2 2 0 0 0-4 0v11z',
  star: 'M12 2l3 6.6 7 .8-5.2 4.8 1.4 7-6.2-3.6-6.2 3.6 1.4-7L2 9.4l7-.8z',
  chevL: 'M15 4 7 12l8 8 2-2-6-6 6-6z', chevR: 'M9 4l8 8-8 8-2-2 6-6-6-6z',
};
export function icon(name) {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('width', '20'); s.setAttribute('height', '20'); s.setAttribute('aria-hidden', 'true');
  const p = document.createElementNS(s.namespaceURI, 'path');
  p.setAttribute('d', P[name] || P.through); p.setAttribute('fill', 'currentColor'); s.append(p);
  return s;
}
export const stars = (n = 0, of = 3) => h('div.stars', { 'aria-label': `${n} of ${of} stars` },
  Array.from({ length: of }, (_, i) => { const s = icon('star'); if (i >= n) s.style.opacity = .22; return s; }));
export const vnd = (n) => (n == null ? '' : Math.round(n).toLocaleString('vi-VN') + ' ₫');
export const fineText = (a, b) => a == null ? '' : (b && b !== a ? `${vnd(a)} – ${vnd(b)}` : vnd(a));
// fine and points text; figures the law research could not confirm say so
export const penalty = (v) => {
  const t = [fineText(v.fineMin || null, v.fineMax), v.points ? `−${v.points} licence points` : ''].filter(Boolean).join(', ');
  return t && v.verified === false ? `${t} (unconfirmed)` : t;
};
export const btn = (label, fn, cls = '', extra = {}) => h('button.btn', { type: 'button', 'data-nav': '', class: cls, onclick: fn, ...extra }, label);
// sign that best pictures a violation code
export const VIOLATION_SIGN = { no_entry: 'P.102', wrong_way: 'P.102', overtake_prohibited: 'P.125', overtake_right: 'P.125', illegal_stop: 'P.130', illegal_park: 'P.131a', red_light: 'W.209', yellow_light: 'W.209', stop_line: 'W.209', railway: 'W.210', speeding_5_10: 'P.127', speeding_10_20: 'P.127', speeding_20_35: 'P.127', speeding_35: 'P.127' };
export const violationFig = (ctx, v) => {
  const code = v.sign || v.signCode || VIOLATION_SIGN[v.code];
  if (!code) return null; // no sign pictures this rule
  return signFig(ctx, code, code === 'P.127' ? v.limit ?? ctx.rules?.limit ?? 50 : undefined);
};
// sign artwork from the signs module if present, else a plain roundel with the code
export function signFig(ctx, code, value) {
  const box = h('div.fig');
  let el = null;
  try { el = ctx.signs?.dom?.(code, value != null ? { value } : undefined); } catch (e) { console.warn('sign', code, e); }
  if (typeof el === 'string') { box.innerHTML = el; return box; } // markup from our own signs module
  box.append(el || h('div.code', code || '!'));
  if (!el && code && !ctx.signs) import('../signs/signs.js').then((m) => { if (m.signDom) box.replaceChildren(m.signDom(code, value)); }).catch(() => {});
  return box;
}
