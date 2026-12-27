// Adapters to modules owned by others (js/exam/theory.js, js/signs/catalog.js), with plain fallbacks.
import { signFig } from './dom.js';

export const right = (q) => q.correct ?? q.answer;
const shuffle = (a) => a.map((v) => [Math.random(), v]).sort((x, y) => x[0] - y[0]).map((x) => x[1]);

export async function loadTheory(ui) {
  let questions = [];
  try {
    const d = ui.ctx.assets ? await ui.ctx.assets.json('data/questions.json') : await (await fetch(new URL('../../data/questions.json', import.meta.url))).json();
    questions = Array.isArray(d) ? d : d.questions;
  } catch (e) { console.warn('ui: no questions', e); }
  try {
    const { Theory } = await import('../exam/theory.js');
    return new Theory({ questions, exam: ui.data.exam, save: ui.ctx.save });
  } catch (e) { console.warn('ui: theory module unavailable, using fallback', e); }
  const save = ui.ctx.save;
  const wrong = () => save?.get('uiWrong') || [];
  return {
    createExam(format) {
      const n = format === '2027' ? 50 : 30, f = ui.data.exam?.theory?.[format] || {};
      return { format, questions: shuffle(questions).slice(0, f.questions || n), minutes: f.minutes, pass: f.pass };
    },
    grade(paper, answers) {
      const correct = paper.questions.filter((q, i) => answers[i] === right(q)).length;
      const criticalFailed = paper.questions.some((q, i) => q.critical && answers[i] !== right(q));
      return { correct, criticalFailed, passed: !criticalFailed && correct >= (paper.pass ?? Math.ceil(paper.questions.length * .9)) };
    },
    startPractice({ wrongOnly } = {}) {
      let queue = [];
      return {
        next() {
          if (!queue.length) queue = shuffle(wrongOnly ? questions.filter((q) => wrong().includes(q.id)) : questions);
          return queue.pop() || null;
        },
        answer(q, i) {
          const ok = i === right(q), set = new Set(wrong());
          set[ok ? 'delete' : 'add'](q.id); save?.set('uiWrong', [...set]);
          return { correct: ok, explain: q.why };
        },
      };
    },
  };
}

// -> {list:[{code,en,vi,note,values}], trapsFor(sign)->[signs], art(ctx,sign)->Node}
export async function loadSigns() {
  let m = {}, lib = {};
  try { m = await import('../signs/catalog.js'); lib = await import('../signs/signs.js'); } catch (e) { console.warn('ui: signs unavailable', e); }
  const list = (m.LIST || Object.values(m.CATALOG || {})).filter((s) => s.group !== 'supplementary')
    .map((s) => ({ ...s, en: s.name, vi: s.nameVi, note: [s.meaning, s.trap].filter(Boolean).join(' ') }));
  const by = new Map(list.map((s) => [s.code, s]));
  return {
    list,
    // codes named in the trap note, both directions, make the hardest wrong answers
    trapsFor(s) {
      const named = String(s.trap || '').match(/[PWRIS]\.\d+[a-z]?/g) || [];
      for (const o of list) if (String(o.trap || '').includes(s.code)) named.push(o.code);
      return named.map((c) => by.get(c)).filter(Boolean);
    },
    art: (ctx, s) => signFig(ctx.signs?.dom ? ctx : { signs: { dom: lib.signDom } }, s.code, s.values?.[0]),
  };
}
