// Controls: every action with its two keys and its wheel button, all remappable. params.from = screen to go back to.
import { h, btn } from './dom.js';

const GROUPS = [
  ['Driving', ['steerLeft', 'steerRight', 'throttle', 'brake', 'clutch', 'handbrake', 'shiftUp', 'shiftDown']],
  ['Lights and signals', ['signalLeft', 'signalRight', 'hazard', 'lights', 'highBeam', 'flash', 'horn', 'wipers']],
  ['Starting the car', ['seatbelt', 'engine']],
  ['Looking around', ['camera', 'lookLeft', 'lookRight', 'lookBack', 'mirrorTilt']],
  ['Gears (manual)', ['gear1', 'gear2', 'gear3', 'gear4', 'gear5', 'gearN', 'gearR']],
  ['Game', ['pause', 'restart']],
];
const AXES = new Set(['steerLeft', 'steerRight', 'throttle', 'brake', 'clutch']);
const IDLE = 'Select a box, then press the new key or wheel button. Delete empties a key box.';

export function controlsScreen(ui, { from = 'home' } = {}) {
  const inp = ui.ctx.input, cells = [], msg = h('p.note', { role: 'status', 'aria-live': 'polite' }, IDLE);
  let busy = null, freeAt = 0, alive = true;
  const go = () => { stop(); ui.show(from); };
  const say = (t, bad) => { msg.textContent = t; msg.classList.toggle('neg', !!bad); };
  const label = (el, text) => { el.textContent = text || 'Not set'; el.classList.toggle('unset', !text); };
  const refresh = () => { const m = new Map(inp.getBindings().map((b) => [b.action, b])); for (const c of cells) { const b = m.get(c.action); label(c.el, c.slot < 2 ? b?.keys[c.slot] : b?.wheel || b?.gamepad); } };
  const stop = () => { if (!busy) return; const c = busy; busy = null; freeAt = performance.now() + 200; c.el.classList.remove('wait'); c.slot < 2 ? inp.cancelCapture() : inp.calibrate.cancel(); refresh(); };

  async function edit(c, name) {
    if (busy) { const same = busy === c; stop(); say(IDLE); if (same) return; }
    if (c.slot === 2 && !inp.isWheel) return say(inp.pad ? 'Gamepad buttons are fixed. The keyboard and the G920 can be changed.' : 'No wheel detected. Plug it in and press any button on it first.', true);
    if (c.slot === 2 && AXES.has(c.action)) return say('Steering and pedals are set in Wheel setup.', true);
    if (c.slot === 2 && c.action === 'gearN') return say('Neutral is the shifter resting between gears. Nothing to set.');
    busy = c; c.el.classList.add('wait'); c.el.textContent = c.slot < 2 ? 'Press a key' : 'Press a button';
    say(`${name}: ${c.slot < 2 ? 'press the new key. Esc cancels.' : 'press the button on the wheel. Esc cancels.'}`);
    const before = c.slot === 2 ? inp.getBindings() : null;
    const r = c.slot < 2 ? await inp.captureKey() : await inp.calibrate.start(c.action);
    if (!alive || busy !== c) return;
    busy = null; freeAt = performance.now() + 200; c.el.classList.remove('wait');
    if (c.slot < 2) {
      if (!r) say('Nothing changed.');
      else {
        const b = inp.bindKey(c.action, c.slot, r);
        if (!b.ok) say(b.reason, true);
        else if (b.swapped) say(b.swapped.key ? `Saved. ${b.swapped.label} had that key, so it now uses ${b.swapped.key}.` : `Saved. ${b.swapped.label} had that key and lost it.`, !b.swapped.key);
        else say('Saved.');
      }
    } else if (r?.ok) {
      const now = new Map(inp.getBindings().map((b) => [b.action, b.wheel]));
      const lost = before.filter((b) => b.action !== c.action && !b.fixed && b.wheel && !now.get(b.action)).map((b) => b.label);
      say(lost.length ? `Saved. No longer on the wheel: ${lost.join(', ')}.` : 'Saved.', !!lost.length);
    } else say(r?.reason === 'cancelled' ? 'Nothing changed.' : `That did not register: ${r?.reason || 'try again'}.`, r?.reason !== 'cancelled');
    refresh();
  }

  const row = (action, b) => {
    const cell = (slot) => { const el = h('button.btn.key', { type: 'button', 'data-nav': '', 'aria-label': `${b.label}, ${['key', 'second key', 'wheel button'][slot]}` }); const c = { action, slot, el }; el.onclick = () => edit(c, b.label); cells.push(c); return el; };
    return h('div.ctl', h('div', b.label), cell(0), cell(1), cell(2));
  };
  const all = new Map((inp?.getBindings() ?? []).map((b) => [b.action, b]));
  const list = h('div.col.grow.scroll', GROUPS.map(([t, as]) => [h('h3', t), h('div.rows', as.filter((a) => all.has(a)).map((a) => row(a, all.get(a))))]));
  const side = h('div.col', { style: 'width:25%' }, msg,
    btn('Reset keyboard', () => { stop(); inp.resetKeys(); refresh(); say('Keyboard is back to the original keys.'); }, 'danger'),
    btn('Wheel setup', () => { stop(); ui.show('wheel', { then: ['controls', { from }] }); }),
    h('p.dim.sm', 'Menus always use the arrow keys, Enter and Esc. Esc also pauses while driving. Those cannot be changed.'),
    h('p.dim.sm', 'On the wheel, pressing both indicator buttons together turns on the hazard lights.'));
  const view = ui.page('Controls', 'Phím điều khiển', [h('div.col.grow', h('div.ctl.th', h('div', 'Action'), h('div', 'Key'), h('div', 'Second key'), h('div', inp?.pad && !inp.isWheel ? 'Gamepad' : 'Wheel')), list), side], { back: go });
  view.back = () => { if (busy) { stop(); return say('Nothing changed.'); } if (performance.now() >= freeAt) go(); };
  view.keys = { delete: () => { const c = cells.find((c) => c.el === ui.focused); if (!c || busy) return; if (c.slot > 1) return say('Delete only empties key boxes.', true); inp.clearKey(c.action, c.slot); refresh(); say(`Emptied: ${all.get(c.action).label}.`); } };
  view.dispose = () => { alive = false; stop(); };
  if (from !== 'home' && from !== 'settings') view.el.classList.add('over');
  if (inp) refresh();
  return view;
}
