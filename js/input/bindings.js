// Default maps. Button tokens: 0..63 = gamepad button index; 64..67 = hat up/right/down/left.
export const HAT = 64, HAT_UP = 64, HAT_RIGHT = 65, HAT_DOWN = 66, HAT_LEFT = 67, TOKENS = 68;

// G920 in Chrome/Edge on Windows (mapping ""). Axis order assumed to follow HID usages X,Y,Z,Rz; hat (usage 0x39) is axis 9.
// NOT verified on hardware; calibration overrides every entry.
export const G920 = {
  steer: { axis: 0, left: -1, centre: 0, right: 1 },
  throttle: { axis: 1, rest: 1, full: -1 },
  brake: { axis: 2, rest: 1, full: -1 },
  clutch: { axis: 5, rest: 1, full: -1 },
  hatAxis: 9,
  tap: { handbrake: [0], confirm: [0], horn: [1], back: [1], engine: [2], lights: [3], shiftUp: [4], shiftDown: [5], pause: [6], camera: [7],
    signalRight: [8], signalLeft: [9], seatbelt: [10], wipers: [HAT_UP], lookBack: [HAT_DOWN], lookLeft: [HAT_LEFT], lookRight: [HAT_RIGHT],
    menuUp: [HAT_UP], menuDown: [HAT_DOWN], menuLeft: [HAT_LEFT], menuRight: [HAT_RIGHT] },
  hold: { highBeam: [3], seatbelt: [7], flash: [HAT_UP] },
  gears: { 1: [12], 2: [13], 3: [14], 4: [15], 5: [16], 6: [17], R: [11, 18] },
};

// W3C "standard" gamepad. Pedals are trigger button values; clutch = right stick pulled down.
export const STANDARD = {
  tap: { handbrake: [0], confirm: [0], horn: [1], back: [1], engine: [2], lights: [3], signalLeft: [4], signalRight: [5], camera: [8], pause: [9],
    shiftDown: [10], shiftUp: [11], wipers: [12], lookBack: [13], lookLeft: [14], lookRight: [15], seatbelt: [16],
    menuUp: [12], menuDown: [13], menuLeft: [14], menuRight: [15] },
  hold: { highBeam: [3], seatbelt: [8], flash: [12] },
};

export const KEYS = {
  steerLeft: ['KeyA', 'ArrowLeft'], steerRight: ['KeyD', 'ArrowRight'], throttle: ['KeyW', 'ArrowUp'], brake: ['KeyS', 'ArrowDown'], clutch: ['ShiftLeft'],
  signalLeft: ['KeyQ'], signalRight: ['KeyE'], hazard: ['KeyZ'], shiftUp: ['KeyR'], shiftDown: ['KeyF'],
  handbrake: ['Space'], confirm: ['Enter'], engine: ['KeyI'], seatbelt: ['KeyB'], horn: ['KeyH'], lights: ['KeyL'], highBeam: ['KeyK'], flash: ['KeyJ'],
  wipers: ['KeyV'], camera: ['KeyC'], lookLeft: ['Comma'], lookRight: ['Period'], lookBack: ['KeyX'], pause: ['KeyP'], restart: ['Backspace'],
  menuUp: ['ArrowUp'], menuDown: ['ArrowDown'], menuLeft: ['ArrowLeft'], menuRight: ['ArrowRight'],
};
Object.assign(KEYS, { mirrorTilt: ['KeyM'], gear1: ['Digit1'], gear2: ['Digit2'], gear3: ['Digit3'], gear4: ['Digit4'], gear5: ['Digit5'], gear6: ['Digit6'], gearN: ['Digit0'], gearR: ['Backquote'] });
export const GEAR_OF = { gear1: 1, gear2: 2, gear3: 3, gear4: 4, gear5: 5, gear6: 6, gearN: 0, gearR: -1 };
// Menus always answer to the arrows, Enter and Esc, so no remapping can lock you out of the screen that undoes it.
export const FIXED = new Set(['confirm', 'back', 'menuUp', 'menuDown', 'menuLeft', 'menuRight']);
export const RESERVED = new Set(['Escape', 'Enter', 'NumpadEnter', 'Tab', 'CapsLock', 'ContextMenu', 'MetaLeft', 'MetaRight', 'ControlLeft', 'ControlRight', 'AltLeft', 'AltRight', 'PrintScreen']);
export const reservedKey = (c) => !c || RESERVED.has(c) || /^F\d+$/.test(c);

export const LABELS = {
  steerLeft: 'Steer left', steerRight: 'Steer right', throttle: 'Accelerator (chân ga)', brake: 'Brake (chân phanh)', clutch: 'Clutch (chân côn)',
  signalLeft: 'Left indicator (xi nhan trái)', signalRight: 'Right indicator (xi nhan phải)', hazard: 'Hazard lights (đèn cảnh báo)',
  shiftUp: 'Shift up / selector toward D', shiftDown: 'Shift down / selector toward P', handbrake: 'Handbrake (phanh tay)', confirm: 'Confirm', back: 'Back (menus)',
  engine: 'Engine start/stop', seatbelt: 'Seatbelt (dây an toàn)', horn: 'Horn (còi)', lights: 'Headlights', highBeam: 'High beam (đèn pha)',
  flash: 'Flash high beam', wipers: 'Wipers (gạt mưa)', camera: 'Change camera', lookLeft: 'Look left', lookRight: 'Look right', lookBack: 'Look back',
  pause: 'Pause / menu', restart: 'Restart', mirrorTilt: 'Tilt mirrors down (parking)',
  gear1: '1st gear', gear2: '2nd gear', gear3: '3rd gear', gear4: '4th gear', gear5: '5th gear', gear6: '6th gear', gearN: 'Neutral', gearR: 'Reverse gear', menuUp: 'Menu up', menuDown: 'Menu down', menuLeft: 'Menu left', menuRight: 'Menu right',
};
export const HELD = new Set(['horn', 'flash', 'lookLeft', 'lookRight', 'lookBack']);
export const HAZARD_CHORD = 'Press both indicator buttons together';

const PAD_NAMES = ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'View', 'Menu', 'LS', 'RS', 'D-pad up', 'D-pad down', 'D-pad left', 'D-pad right', 'Guide'];
const WHEEL_NAMES = ['A', 'B', 'X', 'Y', 'Right paddle', 'Left paddle', 'Menu ≡', 'View ⧉', 'RSB', 'LSB', 'Xbox button'];
export function tokenName(t, wheel) {
  if (t >= HAT) return ['D-pad up', 'D-pad right', 'D-pad down', 'D-pad left'][t - HAT];
  return (wheel ? WHEEL_NAMES : PAD_NAMES)[t] ?? `Button ${t}`;
}
const NICE = { ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', ShiftLeft: 'Left Shift', ShiftRight: 'Right Shift', Space: 'Space', Comma: ',', Period: '.', Slash: '/', Backslash: '\\', Semicolon: ';', Quote: "'",
  BracketLeft: '[', BracketRight: ']', Minus: '-', Equal: '=', Backquote: '`', PageUp: 'Page Up', PageDown: 'Page Down', NumpadAdd: 'Num +', NumpadSubtract: 'Num -', NumpadMultiply: 'Num *', NumpadDivide: 'Num /', NumpadDecimal: 'Num .', Escape: 'Esc' };
export function keyName(code) { return NICE[code] ?? code.replace(/^Key|^Digit/, '').replace(/^Numpad/, 'Num '); }
