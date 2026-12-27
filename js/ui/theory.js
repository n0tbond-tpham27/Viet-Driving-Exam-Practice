// Theory hub, question runner, theory result and sign trainer.
import { h, btn } from './dom.js';
import { loadTheory, loadSigns, right } from './data.js';

const LETTERS = 'ABCD';

function theory(ui) {
  const f = ui.ctx.settings?.get('examFormat') || 'current';
  const n = f === '2027' ? 50 : 30;
  const item = (title, vi, text, fn, extra) => btn([h('div.n', title), h('div.vi', vi), h('div.sm', text)], fn, 'card', extra);
  return ui.page('Theory', 'Lý thuyết', h('div.col.grow',
    h('div.grid',
      item('Practice', 'Ôn tập', 'One question at a time, answer and reason straight away.', () => ui.show('quiz', { mode: 'practice' }), { 'data-autofocus': '' }),
      item(`Mock exam, ${n} questions`, 'Thi thử', f === '2027' ? 'Timed, 50 questions, the format from March 2027.' : 'Timed. One wrong critical question fails the lot.', () => ui.show('quiz', { mode: 'mock', format: f })),
      item(`Mock exam, ${80 - n} questions`, f === '2027' ? 'Bộ 30 câu' : 'Bộ 50 câu', 'The other format, in case your test centre differs.', () => ui.show('quiz', { mode: 'mock', format: f === '2027' ? 'current' : '2027' })),
      item('My mistakes', 'Câu trả lời sai', 'Only the ones you got wrong. They leave when you get them right.', () => ui.show('quiz', { mode: 'mistakes' })),
      item('Sign trainer', 'Biển báo', 'Sixty seconds. Name the sign before it is behind you.', () => ui.show('signs'))),
    h('p.note', 'The official 2027 question set is not published yet. The 50-question mode uses the current question bank.'),
    h('p.dim.sm', 'Questions are shown in Vietnamese, as at the exam. Press E or the English button to translate where a translation exists.')));
}

const img = (q) => {
  if (!q.img) return null;
  const el = h('img.qimg', { src: new URL('../../' + q.img, import.meta.url).href, alt: 'Figure for the question' });
  el.onerror = () => el.replaceWith(h('p.dim', 'Figure missing: ' + q.img));
  return el;
};

function questionView(q, state, english, onPick) {
  const en = english ? q.en || null : null;
  const ok = right(q);
  const answers = q.a.map((a, i) => {
    let cls = 'ans';
    if (state.reveal) cls += i === ok ? ' ok' : i === state.pick ? ' bad' : '';
    else if (i === state.pick) cls += ' sel';
    const mark = state.reveal ? (i === ok ? 'Correct' : i === state.pick ? 'Your answer' : null) : null;
    return btn([h('i', LETTERS[i] || i + 1), h('div.grow', a, en?.a?.[i] ? h('div.vi', en.a[i]) : null), mark ? h('b.sm', mark) : null], () => onPick(i), cls);
  });
  return [
    q.critical ? h('div.neg', 'Critical question (câu điểm liệt)') : null,
    h('div.q', q.q), en?.q ? h('div.dim', en.q) : english ? h('div.dim.sm', 'No English translation for this question.') : null,
    img(q), h('div.rows', answers),
  ].filter(Boolean);
}

function quiz(ui, params) {
  const mode = params.mode || 'practice';
  let api, practice, q, exam, i = 0, english = false, state = {}, answers = [], left = 0, armed = false, done = false, alive = true, streak = 0;
  const main = h('div.col.grow.scroll'), side = h('div.col', { hidden: mode !== 'mock' }), clock = h('div.num', { style: 'font-size:2em' }), count = h('span.dim');
  const enBtn = btn('English (E)', () => toggle());
  const RESTORE = 10, NEED = 8;
  let asked = 0, good = 0;
  const titles = { restore: ['Restore your licence', 'Phục hồi điểm'], practice: ['Practice', 'Ôn tập'], mock: ['Mock exam', 'Thi thử'], mistakes: ['My mistakes', 'Câu sai'] };
  const view = ui.page(...titles[mode], [main, side], { back: () => ui.show(mode === 'restore' ? 'suspended' : 'theory'), tail: [count, clock, enBtn] });
  const toggle = () => { english = !english; draw(); };
  view.keys = { e: toggle };
  for (let k = 0; k < 4; k++) view.keys[k + 1] = () => q && k < q.a.length && pick(k);

  function draw() {
    if (!q) return;
    const nav = () => [...main.querySelectorAll('[data-nav]')];
    const idx = nav().indexOf(ui.focused);
    main.textContent = '';
    main.append(...questionView(q, state, english, pick));
    if (mode === 'mock') {
      main.append(h('div.btns', btn('Previous', () => go(i - 1)), btn('Next', () => go(i + 1)),
        btn(armed ? `Press again to submit (${answers.filter((a) => a == null).length} unanswered)` : 'Submit exam', submit, 'pri')));
      side.textContent = '';
      side.append(h('div.qnav', exam.questions.map((_, k) => h('button', { type: 'button', 'data-nav': '', class: (answers[k] != null ? 'done ' : '') + (k === i ? 'cur' : ''), onclick: () => go(k) }, String(k + 1)))));
      if (exam.format === '2027') main.append(h('p.dim.sm', 'Official 2027 questions are not published yet; these come from the current bank.'));
      count.textContent = `${i + 1} of ${exam.questions.length}`;
    } else if (state.reveal) {
      main.append(h('div.note', h('b', state.pick === right(q) ? 'Right.' : 'Wrong.'), ' ', state.explain || q.why || `The answer is ${LETTERS[right(q)]}.`), h('div.btns', btn('Next question', next, 'pri', { 'data-next': '' })));
    }
    const all = nav(), nx = main.querySelector('[data-next]');
    if (nx) ui.focus(nx);
    else if (idx >= 0) ui.focus(all[Math.min(idx, all.length - 1)]);
    else if (!ui.focused?.isConnected) ui.focus(all[0]);
  }
  const top = () => ui.focus(main.querySelector('[data-nav]'));

  function pick(k) {
    if (done) return;
    if (mode === 'mock') { answers[i] = k; state.pick = k; armed = false; return i < exam.questions.length - 1 ? go(i + 1) : draw(); }
    if (state.reveal) return;
    const r = practice.answer(q, k);
    asked++; if (k === right(q)) good++;
    state = { pick: k, reveal: true, explain: r?.explain };
    streak = k === right(q) ? streak + 1 : 0; count.textContent = mode === 'restore' ? `${good} right of ${asked}, need ${NEED} of ${RESTORE}` : streak > 1 ? `${streak} in a row` : '';
    draw();
  }
  function go(k) {
    i = Math.max(0, Math.min(exam.questions.length - 1, k));
    q = exam.questions[i]; state = { pick: answers[i] }; draw(); top();
  }
  function next() {
    if (mode === 'restore' && asked >= RESTORE) return restored();
    q = practice.next(); state = {};
    if (!q) { main.textContent = ''; main.append(h('p', mode === 'mistakes' ? 'No mistakes waiting. Either you are good or you have not practised yet.' : 'No questions are installed (data/questions.json).')); return; }
    draw(); top();
  }
  function restored() {
    const ok = good >= NEED;
    if (ok) { ui.ctx.rules?.restoreLicence?.(); if (!ui.ctx.rules) ui.ctx.save?.set('licence', { ...ui.ctx.save.get('licence'), points: 12 }); }
    q = null; main.textContent = '';
    main.append(h('h2', ok ? 'Points restored. Try to keep them.' : `${good} of ${RESTORE}. You need ${NEED}.`), h('div.btns', ok ? btn('Main menu', () => { ui.emit('quit'); ui.show('home'); }, 'pri') : btn('Try again', () => ui.show('quiz', { mode: 'restore' }), 'pri')));
    ui.focus(main.querySelector('[data-nav]'));
  }
  function submit() {
    if (done) return;
    if (!armed && left > 0 && answers.some((a) => a == null)) { armed = true; return draw(); }
    done = true;
    ui.show('theoryResult', { exam, answers, grade: api.grade(exam, answers) });
  }

  loadTheory(ui).then((a) => {
    if (!alive) return;
    api = a;
    if (mode === 'mock') {
      exam = api.createExam(params.format || 'current');
      if (!exam.questions.length) { main.append(h('p', 'No questions are installed (data/questions.json).')); return; }
      answers = new Array(exam.questions.length).fill(null); left = (exam.minutes || 0) * 60; go(0);
    } else { practice = api.startPractice({ wrongOnly: mode === 'mistakes' }); next(); }
  });
  let shown = '';
  const tick = setInterval(() => {
    if (mode !== 'mock' || !exam?.minutes || done) return;
    left -= .25;
    const s = Math.max(0, Math.ceil(left)), t = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
    if (t !== shown) { clock.textContent = shown = t; clock.classList.toggle('neg', s < 60); }
    if (left <= 0) submit();
  }, 250);
  view.dispose = () => { alive = false; clearInterval(tick); };
  return view;
}

function theoryResult(ui, { exam, answers = [], grade = {} }) {
  const wrong = exam.questions.map((q, i) => [q, answers[i], i]).filter(([q, a]) => a !== right(q));
  const passed = grade.passed ?? grade.pass;
  return ui.page('Mock exam result', 'Kết quả thi thử', [
    h('div.col', { style: 'width:30%' },
      h('h2', passed ? h('span.pos', 'ĐẠT. Passed.') : h('span.neg', 'KHÔNG ĐẠT. Failed.')),
      h('div.num', { style: 'font-size:3em' }, `${grade.correct ?? exam.questions.length - wrong.length} / ${exam.questions.length}`),
      h('p.dim', typeof exam.pass === 'number' ? `Pass mark ${exam.pass}.` : ''),
      (grade.criticalFailed ?? wrong.some(([q]) => q.critical)) ? h('p.neg', 'A critical question was wrong, which fails the exam on its own.') : null,
      h('div.grow'), h('div.btns', btn('Another mock', () => ui.show('quiz', { mode: 'mock', format: exam.format }), 'pri'), btn('Theory menu', () => ui.show('theory')))),
    h('div.col.grow.scroll', wrong.length ? wrong.map(([q, a, i]) => h('div.panel.col', { tabindex: '-1', 'data-nav': '', style: 'flex:none;border:2px solid transparent' },
      h('b', `${i + 1}. ${q.q}`), q.critical ? h('div.neg.sm', 'Critical question') : null, img(q),
      h('div.neg', a == null ? 'Not answered.' : `You: ${LETTERS[a]}. ${q.a[a]}`), h('div.pos', `Answer: ${LETTERS[right(q)]}. ${q.a[right(q)]}`),
      q.why ? h('div.sm', q.why) : null)) : h('p', 'Nothing to review. Annoyingly correct.')),
  ], { back: () => ui.show('theory') });
}

function signsGame(ui) {
  let alive = true, pool = [], cur = null, time = 60, score = 0, streak = 0, locked = false, timer = 0, wait = 0, set = null;
  const main = h('div.col.grow', { style: 'align-items:center;justify-content:center;gap:3vh' });
  const clock = h('span.num', { style: 'font-size:2em' }), scoreEl = h('span.dim');
  const view = ui.page('Sign trainer', 'Biển báo', main, { back: () => ui.show('theory'), tail: [scoreEl, clock] });
  const rand = (a) => a[Math.floor(Math.random() * a.length)];

  function ask() {
    locked = false;
    cur = rand(pool.filter((s) => s !== cur));
    const options = [cur];
    const traps = set.trapsFor(cur).filter((s) => s !== cur);
    const same = pool.filter((s) => s.code[0] === cur.code[0]);
    for (let guard = 0; options.length < 4 && guard < 200; guard++) {
      const c = traps.length && guard < 6 ? rand(traps) : rand(guard < 40 && same.length > 3 ? same : pool);
      if (!options.includes(c) && !options.some((o) => (o.vi || o.en) === (c.vi || c.en))) options.push(c);
    }
    options.sort(() => Math.random() - .5);
    const art = h('div.fig', { style: 'width:30vh;height:30vh;font-size:3em' }, set.art(ui.ctx, cur));
    const note = h('div.note', { style: 'min-height:3em;width:min(44em,100%)' });
    const buttons = options.map((o, k) => btn([h('i', LETTERS[k]), h('div', ui.tx(o.en, o.vi))], () => {
      if (locked) return;
      locked = true;
      const ok = o === cur;
      buttons[k].classList.add(ok ? 'ok' : 'bad'); buttons[options.indexOf(cur)].classList.add('ok');
      streak = ok ? streak + 1 : 0;
      if (ok) score += 1 + Math.floor(streak / 5); else time -= 3;
      note.textContent = ok ? (streak > 2 ? `${streak} in a row.` : 'Right.') : `That was ${cur.code}. ${cur.note || ''}`;
      scoreEl.textContent = `Score ${score}`;
      wait = setTimeout(ask, ok ? 550 : 1800);
    }, 'ans'));
    main.textContent = '';
    main.append(art, h('div.grid', { style: 'grid-template-columns:1fr 1fr;width:min(52em,100%)' }, buttons), note);
    ui.focus(buttons[0]);
  }
  function over() {
    clearInterval(timer); clearTimeout(wait);
    const best = Math.max(score, ui.ctx.save?.get('signBest') || 0);
    ui.ctx.save?.set('signBest', best);
    main.textContent = '';
    main.append(h('h2', `Time. ${score} points.`), h('p.dim', `Your best is ${best}.`), h('div.btns', btn('Again', () => ui.show('signs'), 'pri'), btn('Theory menu', () => ui.show('theory'))));
    ui.focus(main.querySelector('[data-nav]'));
  }
  loadSigns().then((s) => {
    if (!alive) return;
    set = s; pool = s.list;
    if (pool.length < 4) { main.append(h('p', 'The sign catalogue is not installed yet (js/signs/catalog.js).')); return; }
    ask();
    timer = setInterval(() => { if (!locked) time -= .2; clock.textContent = Math.max(0, Math.ceil(time)) + ' s'; if (time <= 0) over(); }, 200);
  });
  view.dispose = () => { alive = false; clearInterval(timer); clearTimeout(wait); };
  return view;
}

export const theoryScreens = { theory, quiz, theoryResult, signs: signsGame };
