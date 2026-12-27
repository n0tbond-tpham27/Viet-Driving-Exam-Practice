// Wheel setup: guided calibration (input.calibrate), live bars, force feedback direction test.
import { h, btn } from './dom.js';

const LABEL = {
  steerLeft: 'Turn the wheel fully left and hold.', steerRight: 'Turn the wheel fully right and hold.', centre: 'Let the wheel rest in the centre.',
  throttle: 'Press the accelerator (right pedal) all the way, then release.', brake: 'Press the brake (middle pedal) all the way, then release.', clutch: 'Press the clutch (left pedal) all the way, then release.',
  signalLeft: 'Press the button you want for the LEFT indicator.', signalRight: 'Press the button you want for the RIGHT indicator.',
  shiftDown: 'Pull the paddle you want for shifting down.', shiftUp: 'Pull the paddle you want for shifting up.', handbrake: 'Press the handbrake button.',
  confirm: 'Press your "select" button.', back: 'Press your "back" button.', engine: 'Press the engine start button.', lights: 'Press the headlights button.',
  highBeam: 'Press the high beam button.', horn: 'Press the horn button.', wipers: 'Press the wipers button.', seatbelt: 'Press the seatbelt button.', camera: 'Press the camera button.',
  lookLeft: 'Press the button to look left.', lookRight: 'Press the button to look right.', lookBack: 'Press the button to look behind.', pause: 'Press the pause button.',
  menuUp: 'Press D-pad up.', menuDown: 'Press D-pad down.', menuLeft: 'Press D-pad left.', menuRight: 'Press D-pad right.',
  gear1: 'Shifter into 1st.', gear2: 'Shifter into 2nd.', gear3: 'Shifter into 3rd.', gear4: 'Shifter into 4th.', gear5: 'Shifter into 5th.', gear6: 'Shifter into 6th.', gearR: 'Shifter into reverse.',
};
const GROUPS = [
  ['axes', 'Wheel and pedals', (s) => /^(steer|centre|throttle|brake|clutch)/.test(s)],
  ['buttons', 'Buttons', (s) => !/^(steer|centre|throttle|brake|clutch|gear|menu)/.test(s)],
  ['gears', 'H-shifter', (s) => /^gear/.test(s)],
];

export function wheelScreen(ui, { then } = {}) {
  const inp = ui.ctx.input;
  let alive = true, queue = [], k = 0, raf = 0;
  const main = h('div.col.grow'), bars = {}, status = h('div.dim'), pressed = h('div.dim.sm');
  const bar = (key, name) => { bars[key] = h('i'); return h('div.barrow', h('span', name), h('div.bar', bars[key])); };
  const live = h('div.col.panel', { style: 'width:40%' }, h('h3', 'Live input'), status, bar('steer', 'Steering'), bar('throttle', 'Accelerator'), bar('brake', 'Brake'), bar('clutch', 'Clutch'), h('div.barrow', h('span', 'Shifter'), bars.gear = h('b', '-')), pressed);
  const done = () => (then ? ui.show(...then) : ui.show('home'));
  const view = ui.page('Wheel setup', 'Cài đặt vô lăng', [main, live], { back: () => { inp?.calibrate?.cancel?.(); done(); } });

  const screen = (...kids) => { main.textContent = ''; main.append(...kids.flat().filter(Boolean)); ui.focus(main.querySelector('[data-autofocus]') || main.querySelector('[data-nav]')); };

  function menu(msg) {
    queue = [];
    const steps = inp?.calibrate?.steps || [];
    screen(msg ? h('p.note', msg) : h('p', 'Plug in the G920, set the switch position, then press any button on it so the browser notices it. Move things and watch the bars.'),
      h('div.rows', GROUPS.map(([id, name, match]) => { const list = steps.filter(match); return list.length ? btn(`Calibrate ${name.toLowerCase()}`, () => { queue = list; k = 0; step(); }, id === 'axes' ? 'pri' : '') : null; }),
        inp?.ffb ? btn('Test force feedback', ffb) : null,
        inp?.calibrate?.reset ? btn('Reset to factory mapping', () => { inp.calibrate.reset(); menu('Mapping reset.'); }, 'danger') : null,
        btn('Done', done, '', { 'data-autofocus': '' })),
      steps.length ? null : h('p.dim', 'Calibration is not available in this build.'));
  }

  async function step() {
    if (!alive) return;
    const s = queue[k];
    if (!s) return menu('Saved.');
    const msg = h('p.neg'), mine = ++step.id;
    const skip = () => { inp.calibrate.cancel(); k++; step(); };
    screen(h('p.dim', `Step ${k + 1} of ${queue.length}`), h('h2', LABEL[s] || s), msg,
      h('div.btns', btn('Skip', skip, 'pri'), btn('Try again', () => { inp.calibrate.cancel(); step(); }), btn('Stop', () => { inp.calibrate.cancel(); menu(); })),
      h('p.dim.sm', 'Wheel buttons are being recorded right now, so use the mouse or keyboard to skip.'));
    const r = await inp.calibrate.start(s);
    if (!alive || mine !== step.id || r?.reason === 'cancelled') return;
    if (r?.ok) { k++; step(); } else msg.textContent = `That did not register: ${r?.reason || 'unknown reason'}.`;
  }
  step.id = 0;

  function ffb() {
    const f = inp.ffb;
    const ask = () => screen(h('h2', 'Did the wheel pull LEFT first?'), h('div.btns',
      btn('Yes, left first', () => { f.confirmTest(true); menu('Force feedback direction confirmed.'); }, 'pri'),
      btn('No, right first', () => { f.confirmTest(false); menu('Direction flipped. Run the test again to check.'); }),
      btn('Nothing moved', () => menu(`No force. ${f.status?.reason || 'Close G HUB effects overrides, use Chrome or Edge, then connect again.'}`))));
    const test = async () => {
      screen(h('h2', 'Hold the wheel lightly.'), h('p', 'It will nudge one way, then the other.'));
      const ok = await f.testForce();
      if (!alive) return;
      ok === false ? menu(`The test did not run. ${f.status?.reason || ''}`) : ask();
    };
    screen(h('h2', 'Force feedback'), h('p', f.status?.connected ? 'Connected.' : f.status?.reason || 'Not connected. The browser will ask you to pick the wheel.'),
      h('div.btns', f.status?.connected ? null : btn('Connect wheel', async () => { await f.request(); if (alive) ffb(); }, 'pri'), f.status?.connected ? btn('Run the test', test, 'pri') : null, btn('Back to setup', () => menu())),
      h('p.dim.sm', 'Connecting needs a mouse click or a key press.'));
  }

  const last = {};
  const write = (key, v) => { if (last[key] !== v) { last[key] = v; if (key === 'steer') { bars.steer.style.left = Math.min(50, 50 + v / 2) + '%'; bars.steer.style.width = Math.max(1, Math.abs(v) / 2) + '%'; } else bars[key].style.width = v + '%'; } };
  const tick = () => {
    if (!alive) return;
    const s = inp?.state || {};
    write('steer', Math.round((s.steer || 0) * 100));
    for (const p of ['throttle', 'brake', 'clutch']) write(p, Math.round((s[p] || 0) * 100));
    const gear = s.gearReq == null ? '-' : s.gearReq === -1 ? 'R' : s.gearReq === 0 ? 'N' : String(s.gearReq);
    if (bars.gear.textContent !== gear) bars.gear.textContent = gear;
    const dev = s.device === 'g920' ? 'G920 connected' : s.device === 'gamepad' ? 'Gamepad connected' : 'No wheel seen yet. Keyboard active.';
    if (status.textContent !== dev) status.textContent = dev;
    let b = '';
    const btns = inp?.pad?.buttons;
    if (btns) for (let i = 0; i < btns.length; i++) if (btns[i].pressed) b += ' ' + i;
    b = b ? 'Buttons held:' + b : '';
    if (pressed.textContent !== b) pressed.textContent = b;
    raf = requestAnimationFrame(tick);
  };
  menu(); tick();
  view.dispose = () => { alive = false; cancelAnimationFrame(raf); inp?.calibrate?.cancel?.(); };
  return view;
}
