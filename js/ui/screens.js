// Menu screens. Each: (ui, params) -> {el, back?, update?, dispose?, keys?}
import { h, btn, icon, stars, vnd, penalty } from './dom.js';
import { drawMap } from './minimap.js';
import { loadTheory } from './data.js';

const TOPIC = { rules: ['Traffic rules', 'Quy tắc giao thông'], culture: ['Culture, ethics, rescue', 'Văn hóa giao thông'], technique: ['Driving technique', 'Kỹ thuật lái xe'], repair: ['Vehicle and repair', 'Cấu tạo và sửa chữa'], signs: ['Road signs', 'Báo hiệu đường bộ'], situations: ['Junction situations', 'Sa hình'] };

export const TIPS = [
  'Seatbelt on before the engine. The examiner notices.',
  'Signal before you move off, change lane or turn. The mirror comes first.',
  'At a zebra crossing, slow down and be ready to stop for whoever is on it.',
  'In Vietnam you drive on the right and overtake on the left.',
  'A yellow centre line separates opposite directions. White separates your own.',
  'Motorbikes will be where you did not expect them. Look twice to the right.',
  'Red is not a suggestion. Neither is the stop line in front of it.',
];
const mapsOf = (ui) => {
  const m = ui.data.maps; const list = Array.isArray(m) ? m : m?.maps;
  return list?.length ? list.map((x) => (typeof x === 'string' ? { id: x, name: x } : x)) : [];
};
export const chaptersOf = (ui) => {
  const d = ui.data.missions;
  if (!d) return [];
  if (d.chapters) {
    const all = d.missions || [];
    return d.chapters.map((c) => ({ ...c, missions: (c.missions || all.filter((m) => m.chapter === c.id)).map((m) => (typeof m === 'string' ? all.find((a) => a.id === m) || { id: m } : m)) }));
  }
  return [{ title: 'Missions', missions: d.missions || d }];
};
export const yardSteps = (ui) => {
  const y = ui.data.exam?.yard;
  const s = Array.isArray(y) ? y : y?.steps;
  if (s?.length) return s.map((x, i) => ({ n: typeof x.id === 'number' ? x.id : x.n ?? i + 1, title: x.name || x.title || x.nameVi, titleVi: x.nameVi || x.titleVi, text: x.instructions || x.brief }));
  return [['Move off', 'Xuất phát'], ['Stop for pedestrians', 'Dừng xe nhường đường cho người đi bộ'], ['Hill stop and start', 'Dừng và khởi hành xe trên dốc'], ['Wheel track and right-angle lane', 'Qua vệt bánh xe và đường hẹp vuông góc'], ['Signalised crossroads', 'Qua ngã tư có đèn tín hiệu'], ['S-bend', 'Qua đường vòng quanh co'], ['Reverse bay parking', 'Ghép xe dọc'], ['Parallel parking', 'Ghép xe ngang'], ['Railway crossing', 'Tạm dừng ở chỗ có đường sắt'], ['Speed up and change gear', 'Tăng tốc, tăng số'], ['Finish', 'Kết thúc']]
    .map(([title, titleVi], i) => ({ n: i + 1, title, titleVi }));
};
const points = (ui) => ui.ctx.rules?.licence?.points ?? ui.ctx.save?.get('licence')?.points ?? 12;
export const dots = (p) => h('div.dots', { 'aria-label': `${p} of 12 points` }, Array.from({ length: 12 }, (_, i) => h('i', { class: i < p ? '' : 'off' })));

function startLast(ui) {
  const l = ui.ctx.save?.get('last');
  if (!l) return ui.show('campaign');
  const { type, ...d } = l; ui.emit(type, d);
}

const day = (d) => new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
// what to do next: each row is a shortcut
function status(ui) {
  const sv = ui.ctx.save, done = sv?.get('missions') || {};
  const next = chaptersOf(ui).flatMap((c) => c.missions).find((m) => !done[m.id]?.stars);
  const item = (label, value, extra, fn) => btn([h('span.dim', label), h('div', h('b', value), extra ? h('div.dim.sm', extra) : null)], fn, 'stat');
  const weak = item('Weakest theory topic', 'Not practised yet', 'Answer a few questions to find out.', () => ui.show('theory'));
  loadTheory(ui).then((api) => {
    const s = api.stats?.();
    const key = typeof s?.weakest === 'string' ? s.weakest : s?.weakest?.topic;
    if (!key || !s.seen) return;
    const t = s.topics?.[key], n = TOPIC[key] || [key];
    weak.lastChild.firstChild.replaceChildren(...ui.tx(n[0], n[1]));
    weak.lastChild.lastChild.textContent = t?.attempts ? `${Math.round((t.right / t.attempts) * 100)}% right so far` : '';
  }).catch((e) => console.warn('ui stats', e));
  const yard = sv?.get('yard'), last = sv?.get('lastYard');
  const f = ui.ctx.settings?.get('examFormat') === '2027' ? '2027' : 'current';
  const date = sv?.get('examDate'), days = date ? Math.ceil((new Date(date + 'T00:00') - Date.now()) / 864e5) : null;
  return h('div.rows',
    next ? item('Next mission', ui.tx(next.title || next.id, next.titleVi), null, () => ui.emit('startMission', { id: next.id })) : item('Campaign', 'All missions have stars', 'Go back for three each.', () => ui.show('campaign')),
    weak,
    item('Last full yard exam', last ? `${last.score} points, ${last.passed ? 'passed' : 'failed'}` : 'Not taken yet', yard?.runs ? `Best pass ${yard.best || '-'}. Passed ${yard.passes} of ${yard.runs}.` : 'Pass mark 80 out of 100.', () => ui.show('yard')),
    item('Your exam', days != null && days >= 0 ? `${day(date)}, in ${days} day${days === 1 ? '' : 's'}` : 'No date set', f === '2027' ? '50 theory questions (2027 format)' : '30 theory questions (current format)', () => ui.show('onboard', { step: 2 })));
}

function home(ui) {
  const about = h('p.about');
  const row = (label, vi, desc, fn) => {
    const b = h('button.row', { type: 'button', 'data-nav': '', onclick: fn }, h('div', h('div.t', label), h('div.vi', vi)), icon('right'));
    b.onfocused = () => { about.textContent = desc; };
    return b;
  };
  const last = ui.ctx.save?.get('last');
  const rows = [
    last && row('Continue', 'Tiếp tục', 'Back to whatever you were doing last.', () => startLast(ui)),
    row('Campaign', 'Bài học trên phố', 'Short missions on real Ho Chi Minh City streets. One habit at a time.', () => ui.show('campaign')),
    row('Exam yard', 'Sát hạch trong hình', 'The 11 yard tests, one at a time or as the full exam.', () => ui.show('yard')),
    row('Road test', 'Sát hạch trên đường', 'Follow the examiner\u2019s commands on public road.', () => ui.show('road')),
    row('Theory', 'Lý thuyết', 'Question practice, timed mock exam, sign trainer.', () => ui.show('theory')),
    row('Free drive', 'Lái tự do', 'Pick a district, the weather and how bad the traffic is.', () => ui.show('free')),
  ];
  const el = h('div.screen.home',
    h('div.left', h('div.brand', h('h1', 'LÁI XE'), h('div', h('h3', 'Class B'), h('div.dim', 'Ho Chi Minh City'))), h('div.gantry', h('div', rows))),
    h('div.right', about, status(ui),
      h('div.grow'),
      h('div.panel.col', h('div', 'Licence points (practice)'), dots(points(ui)), h('div.dim.sm', `${points(ui)} of 12 left`)),
      h('div.btns', btn('My licence', () => ui.show('licence')), btn('Settings', () => ui.show('settings')), btn('Controls', () => ui.show('controls')), btn('Wheel setup', () => ui.show('wheel')), btn('Credits', () => ui.show('credits')))));
  return { el };
}

function campaign(ui) {
  const done = ui.ctx.save?.get('missions') || {};
  const chapters = chaptersOf(ui);
  const info = h('p.note');
  const body = chapters.length ? h('div.col.grow', h('div.col.grow.scroll', chapters.map((c) => [
    h('h3', ui.tx(c.title, c.titleVi)),
    h('div.grid', c.missions.map((m) => {
      const b = btn([h('div.n', m.title || m.name || m.id), m.titleVi ? h('div.vi', m.titleVi) : null, stars(done[m.id]?.stars || 0)], () => ui.emit('startMission', { id: m.id }), 'card');
      b.onfocused = () => { info.textContent = m.brief || m.desc || m.description || ''; };
      return b;
    })),
  ])), info) : h('p', 'Missions are not installed yet (data/missions.json). The exam yard and theory still work.');
  return ui.page('Campaign', 'Bài học', body);
}

function yard(ui) {
  const info = h('p.note', 'Full exam: all tests in order, scored from 100.');
  const tries = ui.ctx.save?.get('yard')?.steps || {};
  const full = btn('Start the full exam', () => ui.emit('startYard', { step: 'full' }), 'pri', { 'data-autofocus': '' });
  const cards = yardSteps(ui).map((s) => {
    const b = btn([h('div.n', `Bài ${s.n}`), h('div', ui.tx(s.title, s.titleVi)), tries[s.n] ? h('div.dim.sm', tries[s.n].clean ? `clean ${tries[s.n].clean} of ${tries[s.n].tries}` : `${tries[s.n].tries} tries, not clean yet`) : null], () => ui.emit('startYard', { step: s.n }), 'card');
    b.onfocused = () => { info.textContent = s.text || `Practise test ${s.n} on its own. No pressure, some penalties.`; };
    return b;
  });
  return ui.page('Exam yard', 'Sa hình', h('div.col.grow', h('div.btns', full), h('div.grow.scroll', h('div.grid', cards)), info));
}

function road(ui) {
  const cmds = ui.data.exam?.roadTest?.commands?.list || [];
  return ui.page('Road test', 'Sát hạch trên đường', h('div.col.grow',
    h('p', 'The examiner gives commands in Vietnamese; subtitles follow your hint setting. Signal, check mirrors, obey signs.'),
    cmds.length ? h('div.grow.scroll', h('table.tbl', h('tr', h('th', 'You will hear'), h('th', 'It means')), cmds.map((c) => h('tr', h('td', c.vi), h('td', c.en)))), h('p.dim.sm', 'Practice phrasing. The wording at your test centre may differ.')) : h('div.grow'),
    h('div.btns', btn('Start road test', () => ui.emit('startRoadTest'), 'pri', { 'data-autofocus': '' }))));
}

// adjustable row: left/right steps, confirm/click cycles
export function optRow(label, values, get, set, fmt = String) {
  const v = h('span');
  const el = h('button.btn.opt', { type: 'button', 'data-nav': '' }, h('span', label), h('span.v', icon('chevL'), v, icon('chevR')));
  const draw = () => { v.textContent = fmt(get()); };
  const step = (d, wrap) => {
    let i = values.indexOf(get());
    if (i < 0) i = values.findIndex((x) => x >= get());
    i = wrap ? (i + d + values.length) % values.length : Math.max(0, Math.min(values.length - 1, i + d));
    set(values[i]); draw();
  };
  el.lr = (d) => step(d, false);
  el.onclick = (e) => step(e.clientX && e.clientX < el.getBoundingClientRect().left + el.offsetWidth * .72 ? -1 : 1, true);
  draw();
  return el;
}
const range = (a, b, s) => Array.from({ length: Math.round((b - a) / s) + 1 }, (_, i) => +(a + i * s).toFixed(2));
const pct = (v) => Math.round(v * 100) + '%';
const cap = (v) => (v === true ? 'On' : v === false ? 'Off' : String(v)[0].toUpperCase() + String(v).slice(1));
export const setting = (ui, key, label, values, fmt = cap) => {
  const s = ui.ctx.settings;
  return optRow(label, values, () => s?.get(key) ?? values[0], (v) => s?.set(key, v), fmt);
};

function settings(ui) {
  const S = (...a) => setting(ui, ...a);
  const group = (t, ...rows) => [h('h3', t), h('div.rows', rows)];
  const vol = (k, l) => S('volume.' + k, l, range(0, 1, .1), pct);
  return ui.page('Settings', 'Cài đặt', [
    h('div.col.grow.scroll',
      h('div.rows', btn('Change keys and buttons', () => ui.show('controls', { from: ui.screen }))),
      group('Driving', S('transmission', 'Transmission', ['auto', 'manual'], (v) => (v === 'auto' ? 'Automatic' : 'Manual')), S('steeringRange', 'Steering range', range(360, 900, 90), (v) => v + '°'), S('ffbStrength', 'Force feedback', range(0, 1, .1), pct), S('strictness', 'Examiner', ['learner', 'real'], (v) => (v === 'real' ? 'As on the day' : 'Forgiving (learner)'))),
      group('View', S('fov', 'Field of view', range(50, 95, 1), (v) => v + '°'), S('seatY', 'Seat height', range(-.15, .15, .03), (v) => Math.round(v * 100) + ' cm'), S('seatZ', 'Seat distance', range(-.15, .15, .03), (v) => Math.round(v * 100) + ' cm'), S('mirrors', 'Mirrors', [0, 1, 2], (v) => ['Off', 'Low', 'Full'][v]), S('hud', 'HUD', ['full', 'minimal']))),
    h('div.col.grow.scroll',
      group('Graphics', S('quality', 'Quality', ['low', 'medium', 'high', 'ultra']), S('reflections', 'Wet and mirror reflections', [false, true]), S('bloom', 'Glow', range(0, 1, .1), pct)),
      group('Learning', S('hints', 'Hint language', ['en', 'both', 'vi'], (v) => ({ en: 'English', both: 'English + Việt', vi: 'Tiếng Việt' }[v])), S('examFormat', 'Theory exam', ['current', '2027'], (v) => (v === 'current' ? '30 questions (current)' : '50 questions (2027)')), S('lawPopups', 'Violation explanations', [false, true])),
      group('Volume', vol('master', 'Everything'), vol('engine', 'Engine'), vol('traffic', 'Traffic'), vol('voice', 'Examiner voice'), vol('ui', 'Menus'))),
  ]);
}

function free(ui) {
  const s = ui.ctx.settings, maps = mapsOf(ui);
  if (!maps.length) maps.push({ id: 'd7', name: 'District 7', nameVi: 'Quận 7' });
  let map = ui.ctx.save?.get('freeMap');
  if (!maps.some((m) => m.id === map)) map = maps[0].id;
  let spawn = ui.ctx.save?.get('freeSpawn'), spawns = [], base = null, alive = true;
  const canvas = h('canvas.pick', { width: 900, height: 900, role: 'img', 'aria-label': 'District map with start points' });
  const list = h('div.col.grow.scroll'), about = h('div.dim.sm');
  const go = () => ui.emit('freeDrive', { map, spawn, time: s?.get('time') || 'day', weather: s?.get('weather') || 'clear', density: s?.get('trafficDensity') ?? .6 });
  const drive = btn('Drive', go, 'pri');
  const draw = () => {
    const g = canvas.getContext('2d');
    g.clearRect(0, 0, 900, 900);
    if (!base) return;
    g.drawImage(base.image, 0, 0);
    spawns.forEach((p, i) => {
      const [x, y] = base.at(p.x, p.z), on = p.id === spawn;
      g.beginPath(); g.arc(x, y, on ? 26 : 17, 0, 7);
      g.fillStyle = on ? '#ffcc00' : '#0b4ea2'; g.strokeStyle = on ? '#111' : '#fff'; g.lineWidth = 4; g.fill(); g.stroke();
      g.fillStyle = on ? '#111' : '#fff'; g.font = `700 ${on ? 30 : 22}px 'LX Sign', sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(String(i + 1), x, y + 1);
    });
  };
  const select = (id) => { spawn = id; ui.ctx.save?.set('freeSpawn', id); draw(); };
  canvas.onclick = (e) => {
    if (!base) return;
    const r = canvas.getBoundingClientRect(), k = Math.min(r.width, r.height) / 900;
    const x = (e.clientX - r.left - (r.width - 900 * k) / 2) / k, y = (e.clientY - r.top - (r.height - 900 * k) / 2) / k;
    let best = -1, bd = 1e9;
    spawns.forEach((p, i) => { const [a, b] = base.at(p.x, p.z), d = Math.hypot(a - x, b - y); if (d < bd) { bd = d; best = i; } });
    if (best >= 0) ui.focus(list.children[best]);
  };
  const load = async (id) => {
    map = id; ui.ctx.save?.set('freeMap', id); base = null; spawns = []; list.textContent = ''; draw();
    try {
      const url = `data/maps/${id}.json`;
      const json = await (ui.ctx.assets ? ui.ctx.assets.json(url) : (await fetch(new URL('../../' + url, import.meta.url))).json());
      if (!alive || map !== id) return;
      spawns = json.spawns || [];
      if (!spawns.some((p) => p.id === spawn)) spawn = spawns[0]?.id;
      list.append(...spawns.map((p, i) => { const b = btn([h('b', String(i + 1)), p.name || p.id], go, 'opt'); b.style.justifyContent = 'flex-start'; b.onfocused = () => select(p.id); return b; }));
      about.textContent = json.attribution || '';
      const picked = spawns.findIndex((p) => p.id === spawn);
      if (picked >= 0 && ui.screen === 'free') ui.focus(list.children[picked]);
      const off = document.createElement('canvas'); off.width = off.height = 900;
      const at = await drawMap(off, json);
      if (alive && map === id) { base = { image: off, at }; draw(); }
    } catch (e) { console.warn('ui map', e); about.textContent = 'The map preview did not load. Drive still works.'; }
  };
  const many = maps.length > 1 ? optRow('District', maps.map((m) => m.id), () => map, load, (id) => maps.find((m) => m.id === id)?.name || id) : null;
  const page = ui.page('Free drive', 'Lái tự do', [
    h('div.col', { style: 'width:24%' }, h('h3', 'Start from'), list),
    h('div.col.grow', many ? h('div.rows', many) : h('div', ui.tx(maps[0].name, maps[0].nameVi)), canvas, about),
    h('div.col', { style: 'width:26%' }, h('div.rows',
      setting(ui, 'time', 'Time', ['day', 'dusk', 'night']), setting(ui, 'weather', 'Weather', ['clear', 'overcast', 'rain']),
      setting(ui, 'trafficDensity', 'Traffic', range(0, 1, .1), pct)), h('div.grow'), drive),
  ]);
  drive.setAttribute('data-autofocus', '');
  queueMicrotask(() => load(map));
  page.dispose = () => { alive = false; };
  return page;
}

function licence(ui) {
  const sv = ui.ctx.save, lic = ui.ctx.rules?.licence || sv?.get('licence') || { points: 12, fines: 0 };
  const stats = sv?.get('stats') || {}, yard = sv?.get('yard') || {}, theory = sv?.get('theory')?.history || [], exams = [...(sv?.get('exams') || []), ...theory], missions = Object.values(sv?.get('missions') || {});
  const card = h('div.gplx',
    h('div', h('h3', 'GIẤY PHÉP LÁI XE'), h('div.vi', 'Driver\u2019s licence, practice copy')),
    h('div', { style: 'display:flex;gap:1.2em' }, h('div.num', { style: 'font-size:4em' }, 'B'), h('div', h('div', 'Holder: learner'), h('div', 'Issued: your own computer'), h('div.num', { style: 'font-size:1.5em' }, `${lic.points} / 12 points`))),
    h('div.grow'), dots(lic.points));
  const rows = [['Fines you would have paid', vnd(lic.fines || 0)], ['Distance driven', (stats.km || 0).toFixed(1) + ' km'], ['Time behind the wheel', Math.round((stats.time || 0) / 60) + ' min'], ['Stars earned', String(missions.reduce((a, m) => a + (m.stars || 0), 0))], ['Exams taken', String(exams.length + (yard.runs || 0))], ['Exams passed', String(exams.filter((e) => e.passed).length + (yard.passes || 0))]];
  const reset = btn('Restore 12 points', () => { const l = { points: 12, fines: 0 }; sv?.set('licence', l); if (ui.ctx.rules?.licence) Object.assign(ui.ctx.rules.licence, l); ui.show('licence'); }, 'danger');
  return ui.page('My licence', 'Giấy phép lái xe', [
    h('div.col', card, h('div.btns', reset)),
    h('div.col.grow.scroll', h('table.tbl', rows.map(([a, b]) => h('tr', h('td', a), h('td', b)))), h('p.dim.sm', 'This is a training game. It grants no right to drive anything.')),
  ]);
}

function pause(ui, { note } = {}) {
  const resume = () => { ui.show('hud'); ui.emit('resume'); };
  const el = h('div.screen.over', { style: 'align-items:center;justify-content:center' },
    h('div.panel.col', { style: 'min-width:22em' }, h('h2', 'Paused'), note ? h('p.note', { style: 'max-width:26em' }, note) : null,
      btn('Resume', resume, 'pri', { 'data-autofocus': '' }),
      btn('Restart', () => { ui.show('hud'); ui.emit('restart'); }),
      btn('Settings', () => ui.show('settings2')),
      btn('Controls', () => ui.show('controls', { from: 'pause' })),
      btn('Quit to menu', () => { ui.emit('quit'); ui.hud.endSession(); ui.show('home'); }, 'danger')));
  return { el, back: resume };
}
// settings reached from pause returns to pause
function settings2(ui) {
  const v = settings(ui);
  const back = () => ui.show('pause');
  v.el.querySelector('.head button').onclick = back;
  v.el.classList.add('over'); v.back = back;
  return v;
}

function why(ui, { violation: v = {} } = {}) {
  const resume = () => { ui.show('hud'); ui.emit('resume'); };
  const el = h('div.screen.over', { style: 'align-items:center;justify-content:center' },
    h('div.panel.col', { style: 'max-width:44em' }, h('h2', ui.tx(v.title || v.code, v.titleVi)),
      h('p', v.explain || 'No explanation on file.'), v.article ? h('p.dim', v.article) : null,
      penalty(v) ? h('p', penalty(v)) : null,
      h('div.btns', btn('Back to driving', resume, 'pri', { 'data-autofocus': '' }))));
  return { el, back: resume };
}

function suspended(ui) {
  const quit = () => { ui.emit('quit'); ui.show('home'); };
  const el = h('div.screen', { style: 'align-items:center;justify-content:center' },
    h('div.panel.col', { style: 'max-width:36em' }, h('h2', 'No licence points left'), h('p', 'On a real licence you would now be off the road until you pass a knowledge check. Here it is ten questions, eight to pass.'),
      h('div.btns', btn('Take the quiz', () => ui.show('quiz', { mode: 'restore' }), 'pri', { 'data-autofocus': '' }), btn('Main menu', quit))));
  return { el, back: quit };
}

// credit files are our own markdown: headings, paragraphs and tables, rendered as text only
function markdown(text) {
  const out = [];
  let table = null;
  const inline = (t) => t.replace(/\*\*|`/g, '').replace(/\[([^\]]*)\]\(([^)]*)\)/g, '$1 ($2)');
  for (const line of text.split('\n')) {
    if (line.startsWith('|')) {
      if (/^\|[\s:|-]+$/.test(line)) continue;
      if (!table) out.push((table = h('table.tbl.sm')));
      table.append(h('tr', line.slice(1).replace(/\|\s*$/, '').split('|').map((c) => h('td', inline(c.trim())))));
      continue;
    }
    table = null;
    if (line.trim()) out.push(line.startsWith('#') ? h('h3', inline(line.replace(/^#+\s*/, ''))) : h('p.sm', inline(line)));
  }
  return out;
}
function credits(ui) {
  const block = (title) => h('div.col.panel', { tabindex: '-1', 'data-nav': '', style: 'flex:none;border:2px solid transparent;overflow-wrap:anywhere' }, h('h2', title));
  const map = block('Maps'), models = block('3D models'), tex = block('Textures and sky'), audio = block('Sound'), type = block('Fonts and engine');
  const fill = async (el, path) => {
    try { const r = await fetch(new URL('../../' + path, import.meta.url)); if (!r.ok) throw new Error(r.status); el.append(...markdown(await r.text())); }
    catch { el.append(h('p.dim', `Missing: ${path}`)); }
  };
  fill(models, 'assets/models/CREDITS.md'); fill(tex, 'assets/tex/CREDITS.md'); fill(audio, 'assets/audio/CREDITS.md');
  type.append(h('p', 'Be Vietnam Pro and Barlow Condensed, SIL Open Font License. three.js, MIT licence.'));
  (async () => {
    for (const m of mapsOf(ui).length ? mapsOf(ui) : [{ id: 'd7', name: 'District 7' }]) {
      try { const j = await (await fetch(new URL(`../../data/maps/${m.id}.json`, import.meta.url))).json(); map.append(h('p', `${m.name || m.id}: ${j.attribution || 'no attribution recorded'}`)); } catch { /* map absent */ }
    }
    map.append(h('p.sm.dim', 'OpenStreetMap data: openstreetmap.org/copyright'));
  })();
  return ui.page('Credits', 'Nguồn tư liệu', h('div.col.grow.scroll', map, models, tex, audio, type));
}

function loading(ui, { progress, label } = {}) {
  const fill = h('i'), what = h('div.dim', label || 'Loading'), tip = h('h2');
  let n = 0, t = 0, manual = progress != null;
  const facts = Object.values(ui.data.law?.violations || {}).map((v) => v.explain).filter(Boolean);
  const tips = facts.length ? facts : TIPS;
  n = Math.floor(Math.random() * tips.length);
  const draw = () => { tip.textContent = tips[n++ % tips.length]; };
  const set = (p, l) => { fill.style.width = Math.round(Math.min(1, p) * 100) + '%'; if (l) what.textContent = l; };
  draw(); if (manual) set(progress);
  const timer = setInterval(() => {
    const a = ui.ctx.assets;
    if (!manual && a?.pending) set(a.done / a.pending);
    if ((t += .2) > 6) { t = 0; draw(); }
  }, 200);
  const el = h('div.screen.loading', h('div.dim', 'Road law, while you wait'), tip, h('div.road', fill), what);
  return { el, progress: (p, l) => { manual = true; set(p, l); }, dispose: () => clearInterval(timer) };
}

function onboard(ui, { step = 0 } = {}) {
  const sv = ui.ctx.save, st = ui.ctx.settings;
  const date = new Date(sv?.get('examDate') || Date.now() + 45 * 864e5);
  const iso = (d) => d.toISOString().slice(0, 10);
  const eff = ui.data.exam?.theory?.['2027']?.from;
  const pickFormat = (d) => { if (eff) st?.set('examFormat', iso(d) >= eff ? '2027' : 'current'); };
  let fmtRow;
  const STEPS = [
    () => { const s = ui.ctx.input?.state; return ['Your wheel', h('p', s?.device === 'g920' ? 'G920 detected. Calibrate it once and forget about it.' : 'No wheel detected yet. Press any button on it. Keyboard and gamepad also work.'), h('div.btns', btn('Calibrate now', () => ui.show('wheel', { then: ['onboard', { step: 1 }] })))]; },
    () => ['Gearbox', h('p', 'Pick what you will sit the exam in. An automatic-only licence does not let you drive a manual.'), h('div.rows', setting(ui, 'transmission', 'Transmission', ['auto', 'manual'], (v) => (v === 'auto' ? 'Automatic' : 'Manual')))],
    () => {
      pickFormat(date);
      const row = optRow('Exam date', Array.from({ length: 79 }, (_, i) => i * 7), () => Math.max(0, Math.min(546, Math.round((date - Date.now()) / 6048e5) * 7)), (days) => { date.setTime(Date.now() + days * 864e5); sv?.set('examDate', iso(date)); pickFormat(date); fmtRow.replaceWith(fmtRow = format()); }, (days) => `${new Date(Date.now() + days * 864e5).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}`);
      const format = () => setting(ui, 'examFormat', 'Theory format', ['current', '2027'], (v) => (v === 'current' ? '30 questions' : '50 questions (2027)'));
      sv?.set('examDate', iso(date));
      fmtRow = format();
      return ['When is your exam?', h('p', eff ? `The format follows the date: the 50-question theory exam applies from ${new Date(eff).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}.` : 'Choose the theory format your test centre will use.'), h('div.rows', row, fmtRow)];
    },
    () => ['Graphics', h('p', 'High suits a recent gaming laptop. Drop it if the picture stutters.'), h('div.rows', setting(ui, 'quality', 'Quality', ['low', 'medium', 'high', 'ultra']))],
  ];
  const [title, ...content] = STEPS[step]();
  const finish = () => { sv?.set('onboarded', true); ui.show('home'); };
  const back = () => (step ? ui.show('onboard', { step: step - 1 }) : finish());
  const el = h('div.screen', { style: 'align-items:center;justify-content:center' },
    h('div.col', { style: 'width:min(40em,90vw);gap:2.5vh' }, h('div.steps', STEPS.map((_, i) => h('i', { class: i <= step ? 'on' : '' }))), h('h2', title), content,
      h('div.btns', btn(step === 3 ? 'Start' : 'Next', () => (step === 3 ? finish() : ui.show('onboard', { step: step + 1 })), 'pri', { 'data-autofocus': '' }), btn(step ? 'Back' : 'Skip setup', back))));
  return { el, back };
}

export const menus = { home, title: home, campaign, yard, road, settings, settings2, free, licence, pause, why, loading, onboard, suspended, credits };
