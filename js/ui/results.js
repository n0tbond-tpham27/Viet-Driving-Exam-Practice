// Mission, yard exam and road test result screens.
import { h, btn, stars, violationFig, penalty } from './dom.js';
import { yardSteps } from './screens.js';

const violRow = (ui, v) => h('div.panel', { style: 'display:flex;gap:1em;flex:none' }, violationFig(ui.ctx, v),
  h('div', h('h3', ui.tx(v.title || v.code, v.titleVi)), v.explain ? h('p', v.explain) : null,
    h('p.sm', [v.article, penalty(v)].filter(Boolean).join('. '))));

const again = (ui, fallback) => btn('Drive again', () => { const l = ui.lastStart || fallback; ui.show('hud'); const { type, ...d } = l; ui.emit(type, d); }, 'pri', { 'data-autofocus': '' });
const next = (ui, id) => (id ? btn('Next mission', () => { ui.show('hud'); ui.emit('startMission', { id }); }, 'pri', { 'data-autofocus': '' }) : null);
const toMenu = (ui) => btn('Main menu', () => { ui.emit('quit'); ui.show('home'); });
const mins = (s) => (s ? `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}` : null);

function result(ui, r = {}) {
  const passed = r.passed ?? (r.stars ?? 0) > 0, v = r.violations || [];
  const leave = () => { ui.emit('quit'); ui.show('home'); };
  return ui.page(passed ? 'Mission complete' : 'Mission failed', r.title || '', [
    h('div.col', { style: 'width:32%' }, stars(r.stars || 0), h('h2', passed ? (v.length ? 'Passed, with notes.' : 'Clean run.') : 'Not this time.'),
      r.reason ? h('p', r.reason) : null, mins(r.time) ? h('p.dim', `Time ${mins(r.time)}`) : null,
      r.xp ? h('p', `+${r.xp} XP`) : null, r.rankUp ? h('p.pos', `New rank: ${r.rank?.title || r.rank?.name || r.rank}`) : null, h('div.grow'), h('div.btns', passed ? next(ui, r.next) : null, again(ui, { type: 'startMission', id: r.id }), toMenu(ui))),
    h('div.col.grow.scroll', v.length ? v.map((x) => violRow(ui, x)) : h('p', 'No violations. The traffic police have nothing to do with you today.')),
  ], { back: leave });
}

// score sheet rows grouped by bài, from whatever shape the exam hands over
function sheet(ui, r) {
  const pens = r.penalties || [];
  const all = r.steps?.length ? r.steps : r.kind !== 'road' && r.mode === 'full' ? yardSteps(ui) : null;
  const steps = all ? all.map((s) => ({ ...s, pens: s.penalties || pens.filter((p) => (p.step ?? p.n) === (s.n ?? s.id)) })) : [{ title: 'Penalties', pens }];
  return h('table.tbl', h('tr', h('th', 'Test'), h('th', 'What happened'), h('th', 'Points')), steps.map((s) => h('tr',
    h('td', s.n != null ? `Bài ${s.n}. ` : '', ui.tx(s.title, s.titleVi)),
    h('td', s.pens.length ? s.pens.map((p) => h('div', p.titleVi || p.title || p.text || p.code, p.titleVi && p.title ? h('div.dim.sm', p.title) : null)) : h('span.dim', s.done === false ? 'Not reached' : 'Clean')),
    h('td', s.pens.length ? h('span.neg', s.pens.some((p) => p.disqualified) ? 'LOẠI' : '−' + (s.points ?? s.pens.reduce((a, p) => a + Math.abs(p.points ?? 5), 0))) : h('span.dim', '0')))));
}

function replay(path, pens, anim) {
  const canvas = h('canvas', { width: 800, height: 600, style: 'width:100%;height:100%;object-fit:contain;min-height:0;background:#1b1e22;border-radius:6px', role: 'img', 'aria-label': 'Top-down replay of your path with penalty markers' });
  const all = [...path, ...pens.filter((p) => p.x != null).map((p) => [p.x, p.z])];
  if (!all.length) return h('p.dim', 'No path was recorded.');
  const xs = all.map((p) => p[0]), zs = all.map((p) => p[1]);
  const x0 = Math.min(...xs), z0 = Math.min(...zs), w = Math.max(...xs) - x0, d = Math.max(...zs) - z0;
  const k = Math.min(720 / Math.max(w, 10), 520 / Math.max(d, 10));
  const X = (x) => 400 + (x - x0 - w / 2) * k, Z = (z) => 300 + (z - z0 - d / 2) * k;
  const g = canvas.getContext('2d');
  const draw = (f) => {
    g.clearRect(0, 0, 800, 600);
    g.lineWidth = 5; g.lineJoin = 'round'; g.strokeStyle = '#f6f8f5'; g.beginPath();
    const n = Math.floor(path.length * f);
    for (let i = 0; i < n; i++) g[i ? 'lineTo' : 'moveTo'](X(path[i][0]), Z(path[i][1]));
    g.stroke();
    if (n) { g.fillStyle = '#ffcc00'; g.beginPath(); g.arc(X(path[n - 1][0]), Z(path[n - 1][1]), 10, 0, 7); g.fill(); }
    g.font = "700 20px 'LX Sign', sans-serif"; g.textAlign = 'center'; g.textBaseline = 'middle';
    pens.forEach((p, i) => {
      if (p.x == null) return;
      g.fillStyle = '#c8102e'; g.strokeStyle = '#fff'; g.lineWidth = 2; g.beginPath(); g.arc(X(p.x), Z(p.z), 15, 0, 7); g.fill(); g.stroke();
      g.fillStyle = '#fff'; g.fillText(String(i + 1), X(p.x), Z(p.z));
    });
  };
  draw(1);
  anim.update = (dt) => { if (anim.f < 1) draw(anim.f = Math.min(1, anim.f + dt / 4)); };
  anim.play = () => { anim.f = 0; };
  return canvas;
}

function examResult(ui, r = {}) {
  const pens = r.penalties || (r.steps || []).flatMap((s) => s.penalties || []);
  const score = r.score ?? Math.max(0, 100 - pens.reduce((a, p) => a + Math.abs(p.points ?? 5), 0));
  const pass = r.passed ?? (!r.disqualified && score >= ((r.kind === 'road' ? ui.data.exam?.roadTest?.current?.passMark : ui.data.exam?.yard?.passMark) ?? 80));
  const anim = { f: 1 };
  const map = replay(r.path || [], pens, anim);
  const view = ui.page(r.kind === 'road' ? 'Road test result' : 'Yard exam result', 'Kết quả', [
    h('div.col', { style: 'width:52%' }, h('h2', pass ? h('span.pos', `ĐẠT. Passed with ${score}.`) : h('span.neg', `KHÔNG ĐẠT. Failed with ${score}.`)),
      r.disqualified ? h('p.neg', 'Disqualified (loại).') : null, r.reason ? h('p', r.reason) : null, h('div.grow.scroll', sheet(ui, { ...r, penalties: pens })),
      h('div.btns', again(ui, r.kind === 'road' ? { type: 'startRoadTest' } : { type: 'startYard', step: r.step ?? 'full' }), btn('Replay path', () => anim.play?.()), toMenu(ui))),
    h('div.col.grow', map, h('p.dim.sm', 'Numbers mark where points were lost, in order.')),
  ], { back: () => { ui.emit('quit'); ui.show('home'); } });
  view.update = (dt) => anim.update?.(dt);
  return view;
}

export const resultScreens = { result, examResult, roadResult: (ui, r = {}) => examResult(ui, { ...r, kind: 'road' }) };
