// node tools/test_input.mjs
import assert from 'node:assert/strict';
import { Input } from '../js/input/input.js';
import { FN, FX } from '../js/input/ffb.js';

const store = (init = {}) => { const d = { steeringRange: 900, ffbStrength: 0.5, transmission: 'manual', ...init }, h = {}; return { d, get: k => d[k], set: (k, v) => { d[k] = v; h[k]?.forEach(f => f(v)); }, onChange: (k, f) => { (h[k] ??= []).push(f); return () => {}; } }; };
const listeners = () => { const m = {}; return { addEventListener: (t, f) => (m[t] ??= []).push(f), removeEventListener() {}, fire: (t, e = {}) => m[t]?.forEach(f => f(e)) }; };
const mkPad = () => ({ id: 'G920 Driving Force Racing Wheel (Vendor: 046d Product: c262)', index: 0, mapping: '', connected: true, axes: new Array(10).fill(0), buttons: Array.from({ length: 19 }, () => ({ pressed: false, value: 0 })) });

// fake HID++ wheel
function mkWheel() {
  const sent = [], l = [];
  let nextSlot = 1;
  return {
    vendorId: 0x046d, productId: 0xc262, opened: false, sent,
    collections: [{ outputReports: [{ reportId: 0x11, items: [{ reportSize: 8, reportCount: 19 }] }, { reportId: 0x12, items: [{ reportSize: 8, reportCount: 63 }] }] }],
    async open() { this.opened = true; },
    addEventListener: (t, f) => l.push(f), removeEventListener() {},
    async sendReport(id, data) {
      const [di, feat, fs] = data, p = data.slice(3);
      sent.push({ id, len: data.length, di, feat, fn: fs & 0xf0, sw: fs & 15, p });
      const r = new Uint8Array(19); r.set([0xff, feat, fs]);
      if (feat === 0) { assert.deepEqual([p[0], p[1]], [0x81, 0x23]); r[3] = 11; }
      else if ((fs & 0xf0) === (FN.GET_INFO & 0xf0)) r[3] = 63;
      else if ((fs & 0xf0) === (FN.DOWNLOAD & 0xf0)) r[3] = p[0] || nextSlot++;
      setTimeout(() => l.forEach(f => f({ reportId: 0x11, data: new DataView(r.buffer) })), 0);
    },
  };
}
const s16 = (p, i) => (((p[i] << 8) | p[i + 1]) << 16) >> 16;
const u16 = (p, i) => (p[i] << 8) | p[i + 1];

const tick = () => new Promise(r => setTimeout(r, 1));
let clock = 0;
const pad = mkPad(), win = listeners(), wheel = mkWheel(), settings = store(), events = [];
let pads = [pad];
const hid = { getDevices: async () => [wheel], requestDevice: async () => [wheel], ...listeners() };
const input = new Input({ settings, bus: { emit: t => events.push(t) } }, { nav: { getGamepads: () => pads }, win, hid, doc: { hidden: false }, now: () => clock });
await input.init();
const step = async (n = 1, forces) => { for (let i = 0; i < n; i++) { if (forces) input.setForces(forces); clock += 16; input.update(1 / 60); await tick(); } };
const cmd = f => wheel.sent.filter(m => m.fn === (f & 0xf0) && m.feat === 11);
const fx = t => cmd(FN.DOWNLOAD).filter(m => (m.p[1] & 0x7f) === t);

// connect handshake
assert.equal(input.ffb.status.connected, true, input.ffb.status.reason);
assert.ok(wheel.sent.every(m => m.di === 0xff && m.sw !== 0 && (m.id === 0x11 ? m.len === 19 : m.len === 63)));
assert.deepEqual([wheel.sent[1].feat, wheel.sent[1].fn, wheel.sent[2].fn], [11, FN.GET_INFO & 0xf0, FN.RESET_ALL & 0xf0]);
assert.equal(wheel.sent[3].id, 0x12); assert.equal(wheel.sent[3].p[1], FX.SPRING | FX.AUTOSTART);

// untouched pedals read released although Chrome reports 0
await step();
assert.ok(events.includes('input:connected'));
assert.deepEqual([input.state.throttle, input.state.brake, input.state.clutch, input.state.device], [0, 0, 0, 'g920']);
Object.assign(pad.axes, { 0: 0.5, 1: 1, 2: 1, 5: 1, 9: 9 / 7 });
await step();
assert.ok(input.state.steer > 0.48 && input.state.steer < 0.52);
pad.axes[1] = -1; pad.axes[2] = 0; await step();
assert.equal(input.state.throttle, 1);
assert.ok(input.state.brake > 0.3 && input.state.brake < 0.45, 'progressive brake ' + input.state.brake);
pad.axes[1] = pad.axes[2] = 1;

// gain and range bytes
await step(10);
assert.deepEqual([...cmd(FN.SET_GAIN)[0].p.slice(0, 4)], [0x80, 0, 0, 0]);
assert.deepEqual([...cmd(FN.SET_APERTURE)[0].p.slice(0, 2)], [3, 132]);

// effects
wheel.sent.length = 0;
const F = { align: 0.5, damper: 0.4, friction: 0.2, vibration: 0.5, vibrationHz: 25, spring: 0.3 };
await step(150, F);
const c = fx(FX.CONSTANT).at(-1);
assert.equal(c.id, 0x11); assert.equal(u16(c.p, 6), Math.round(0.5 * 0x7fff));
const d = fx(FX.DAMPER).at(-1);
assert.deepEqual([d.id, u16(d.p, 6), u16(d.p, 8), u16(d.p, 14), u16(d.p, 16)], [0x12, 0x7fff, Math.round(0.4 * 0x7fff), Math.round(0.4 * 0x7fff), 0x7fff]);
const v = fx(FX.SINE).at(-1);
assert.deepEqual([v.id, u16(v.p, 10), u16(v.p, 6)], [0x12, 40, Math.round(0.15 * 0x7fff)]);
assert.ok(fx(FX.FRICTION).length && fx(FX.SPRING).length);
assert.ok(cmd(FN.DOWNLOAD).every(m => m.p[0] === 0 ? m.p[1] & 0x80 : !(m.p[1] & 0x80)), 'autostart only on allocation');
wheel.sent.length = 0; await step(20, F);
assert.equal(wheel.sent.length, 0, 'unchanged forces are not resent');
await step(100); // game stopped calling setForces
assert.ok(input.ffb._fx.every(f => f.want === 0 && (f.sent === 0 || f.sent === null)));
await step(150, { align: -5, damper: 0, friction: 0, vibration: 0, spring: 0 });
assert.equal(s16(fx(FX.CONSTANT).at(-1).p, 6), Math.round(-0.85 * 0x7fff));
wheel.sent.length = 0; win.fire('blur'); await tick();
assert.equal(wheel.sent[0].fn, FN.RESET_ALL & 0xf0);
await step(5, { align: 1 }); assert.equal(wheel.sent.length, 1, 'nothing while blurred');
win.fire('focus'); await step(20);

// buttons, hat, shifter
const got = [];
for (const a of ['signalLeft', 'signalRight', 'hazard', 'horn', 'back', 'wipers', 'flash', 'lights', 'highBeam', 'shiftUp', 'selectorUp', 'lookLeft']) input.on(a, down => got.push(a + (down ? '' : '-up')));
const press = async (i, frames = 4) => { pad.buttons[i].pressed = true; await step(frames); pad.buttons[i].pressed = false; await step(4); };
await press(9); await press(4); settings.d.transmission = 'auto'; await press(4); await press(1);
assert.deepEqual(got.splice(0), ['signalLeft', 'shiftUp', 'selectorUp', 'horn', 'horn-up']);
input.menuMode = true; await press(1); await press(9); assert.deepEqual(got.splice(0), ['back', 'horn-up']); input.menuMode = false;
await press(3); assert.deepEqual(got.splice(0), ['lights']);
await press(3, 40); assert.deepEqual(got.splice(0), ['highBeam']);
pad.buttons[9].pressed = pad.buttons[8].pressed = true; await step(2); pad.buttons[9].pressed = pad.buttons[8].pressed = false; await step(4);
assert.ok(got.splice(0).includes('hazard'));
pad.axes[9] = 3 / 7; await step(2); pad.axes[9] = 9 / 7; await step();
assert.deepEqual(got.splice(0), ['lookLeft', 'lookLeft-up']);
pad.axes[9] = -1; await step(2); pad.axes[9] = 9 / 7; await step();
assert.deepEqual(got.splice(0), ['wipers']);
assert.equal(input.state.gearReq, null);
pad.buttons[13].pressed = true; await step(); assert.equal(input.state.gearReq, 2);
pad.buttons[13].pressed = false; await step(); assert.equal(input.state.gearReq, 0);

// calibration: inverted pedal on an unexpected axis, untouched at start
pad.axes[3] = 0;
let p = input.calibrate.start('clutch');
for (const val of [-0.98, -0.4, 0.5, 0.96, 0.3, -0.7, -1]) { pad.axes[3] = val; await step(3); }
await step(50);
let r = await p;
assert.deepEqual([r.ok, r.axis, r.rest, r.full], [true, 3, -1, 0.96]);
assert.equal(settings.d.g920map.clutch.axis, 3);
// combined pedals: brake is the positive half of axis 1
pad.axes[1] = 0.00002; await step();
p = input.calibrate.start('brake');
for (const val of [0.4, 0.8, 1, 0.5, 0.00002]) { pad.axes[1] = val; await step(3); }
await step(50); r = await p; assert.ok(r.ok && r.axis === 1 && r.full === 1 && r.rest < 0.01);
// steering and button rebinding
pad.axes[0] = 0; p = input.calibrate.start('steerLeft'); pad.axes[0] = -0.9; await step(70); assert.equal((await p).ok, true);
assert.equal(input.map.steer.left, -0.9);
p = input.calibrate.start('horn'); await step(); pad.buttons[9].pressed = true; await step(); assert.equal((await p).button, 9);
await step(2); pad.buttons[9].pressed = false; await step(4); assert.deepEqual(got, [], 'calibration press is swallowed');
await press(9); assert.deepEqual(got.splice(0), ['horn', 'horn-up']);
p = input.calibrate.start('gearR'); await step(); pad.buttons[18].pressed = true; await step(); await p; await step(2); assert.equal(input.state.gearReq, -1); pad.buttons[18].pressed = false;

// test force + invert
input.menuMode = true; await step(10); wheel.sent.length = 0;
const t = input.ffb.testForce(); await step(100); assert.equal(await t, true);
const levels = fx(FX.CONSTANT).map(m => s16(m.p, 6));
const left = levels.findIndex(x => x < -5000), right = levels.findIndex(x => x > 5000);
assert.ok(left >= 0 && right > left);
input.ffb.confirmTest(false); assert.equal(input.ffb.invert, true);
input.menuMode = false;

// hot-unplug, keyboard
pads = []; await step(); assert.ok(events.includes('input:disconnected'));
win.fire('keydown', { code: 'KeyW' }); win.fire('keydown', { code: 'KeyQ' }); await step(60);
assert.ok(input.state.throttle > 0.9 && input.state.device === 'keyboard'); assert.ok(got.includes('signalLeft'));
assert.ok(input.getBindings().every(b => b.label && b.keyboard !== undefined));
input.dispose();
// no WebHID, no gamepad API: silent
const bare = new Input({}, { nav: null, hid: null }); await bare.init(); bare.update(0.016); bare.setForces({ align: 1 });
assert.equal(bare.ffb.status.supported, false);
console.log('test_input: all passed');

// A button: handbrake when stopped, confirm when moving or in a menu
{
  const pad2 = mkPad(), ctx = { player: { state: { kmh: 0 } }, ui: { blocking: false } };
  const i2 = new Input(ctx, { nav: { getGamepads: () => [pad2] }, hid: null }); const g = [];
  for (const a of ['confirm', 'handbrake']) i2.on(a, () => g.push(a));
  const tap = () => { for (const v of [true, false]) { pad2.buttons[0].pressed = v; for (let n = 0; n < 5; n++) i2.update(1 / 60); } };
  tap(); ctx.player.state.kmh = 30; tap(); ctx.player.state.kmh = 0; ctx.ui.blocking = true; tap();
  assert.deepEqual(g, ['handbrake', 'confirm', 'confirm']);
  console.log('test_input: context button passed');
}
