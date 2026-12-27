// UI: all DOM over the 3D canvas.
//   new UI(ctx); await ui.init(); ui.show(screen, params); ui.update(dt)
// screens: home campaign yard road theory quiz theoryResult signs free licence settings controls wheel onboard pause why loading hud
//          suspended result examResult roadResult
// Emits bus 'ui:action' {type: startMission{id} | startYard{step} | startRoadTest | freeDrive{map,time,weather,density}
//                        | pause | resume | restart | quit}
// ui.blocking is true while a menu covers the game (main should not simulate / feed driving input then).
import { h, btn } from './dom.js';
import { menus } from './screens.js';
import { theoryScreens } from './theory.js';
import { resultScreens } from './results.js';
import { wheelScreen } from './wheel.js';
import { controlsScreen } from './controls.js';
import { HUD } from './hud.js';

const SCREENS = { ...menus, ...theoryScreens, ...resultScreens, wheel: wheelScreen, controls: controlsScreen };
const KEYS = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', Enter: 'confirm', NumpadEnter: 'confirm', ' ': 'confirm', Escape: 'back', Backspace: 'back' };

export class UI {
  constructor(ctx) {
    this.ctx = ctx; this.data = {}; this.screen = null; this.view = null; this.focused = null; this.off = []; this.last = {};
    if (!document.getElementById('lx-css')) {
      document.head.append(h('link', { id: 'lx-css', rel: 'stylesheet', href: new URL('../../css/ui.css', import.meta.url).href }));
    }
    this.root = h('div', { id: 'lx' });
    this.layer = h('div');
    this.hud = new HUD(this);
    this.root.append(this.hud.el, this.layer);
    (ctx.root || document.body).append(this.root);
    this.root.addEventListener('mouseover', (e) => { const n = e.target.closest?.('[data-nav]'); if (n) this.focus(n, false); });
    this.root.addEventListener('focusin', (e) => { const n = e.target.closest?.('[data-nav]'); if (n) this.focus(n, false); });
    this.onKey = (e) => {
      const a = KEYS[e.key] || (this.view?.keys?.[e.key.toLowerCase()] ? e.key.toLowerCase() : null);
      if (!a || e.repeat && a === 'confirm') return;
      if (!this.blocking && (a !== 'back' || e.key === 'Backspace')) return; // Backspace restarts while driving
      e.preventDefault();
      this.nav(a, 'kb');
    };
    addEventListener('keydown', this.onKey);
    const map = { menuUp: 'up', menuDown: 'down', menuLeft: 'left', menuRight: 'right', confirm: 'confirm', back: 'back', menuBack: 'back', pause: 'back' };
    for (const [ev, a] of Object.entries(map)) ctx.input?.on?.(ev, (v) => { if (v !== false) this.nav(a, 'in'); });
    const b = ctx.bus;
    if (b) {
      this.off.push(b.on('env:change', () => {}), b.on('input:connected', () => (this.screen === 'wheel' || this.screen === 'controls' || (this.screen === 'onboard' && !this.params?.step)) && this.show(this.screen, this.params)));
      this.off.push(b.on('mission:end', (d) => this.autoResult('result', d)), b.on('exam:end', (d) => { if (d?.kind === 'yard' && d.mode === 'full' && d.reason !== 'Stopped') ctx.save?.set('lastYard', { score: d.score, passed: d.passed }); }), b.on('exam:end', (d) => this.autoResult(d?.kind === 'road' || d?.mode === 'road' ? 'roadResult' : 'examResult', d)));
      this.hud.listen(b);
      this.off.push(b.on('licence:empty', () => { this.emit('pause'); this.show('suspended'); }));
    }
  }

  async init() {
    const get = async (k, p) => { try { this.data[k] = await (this.ctx.assets ? this.ctx.assets.json(p) : fetch(new URL('../../' + p, import.meta.url)).then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); })); } catch (e) { console.warn('ui: no', p); this.data[k] = null; } };
    await Promise.all([get('missions', 'data/missions.json'), get('exam', 'data/exam.json'), get('law', 'data/law.json'), get('maps', 'data/maps/index.json')]);
  }

  // UI shows a result itself; a later explicit show() from the game simply replaces it.
  autoResult(name, d) {
    if (d?.aborted) return;
    const session = this.hud.endSession();
    if (d?.replay) d = { ...d, path: d.replay.path?.map((p) => (p.length > 2 ? [p[1], p[2]] : p)) };
    queueMicrotask(() => { if (this.screen !== name) this.show(name, { ...session, ...d }); });
  }

  get blocking() { return this.screen !== null && this.screen !== 'hud'; }

  // hint-language aware label: English with the Vietnamese term beside it (or swapped / hidden)
  tx(en, vi) {
    const m = this.ctx.settings?.get('hints') || 'both';
    if (!vi || m === 'en') return [en || vi];
    if (m === 'vi') return [vi];
    return en && en !== vi ? [en, ' ', h('span.vi', vi)] : [vi];
  }

  emit(type, data = {}) {
    if (type === 'startMission' || type === 'startYard' || type === 'startRoadTest' || type === 'freeDrive') {
      this.ctx.save?.set('last', { type, ...data });
      this.lastStart = { type, ...data };
    }
    this.ctx.bus?.emit('ui:action', { type, ...data });
  }

  show(name, params = {}) {
    if (this.view?.dispose) this.view.dispose();
    this.view = null; this.focused = null;
    this.layer.textContent = '';
    if (name === 'hud' || name === null) {
      this.screen = name; this.hud.el.hidden = name === null;
      if (name === 'hud') this.hud.enter(params);
      return;
    }
    const make = SCREENS[name];
    if (!make) { console.warn('ui: unknown screen', name); return this.show('home'); }
    this.screen = name; this.params = params;
    this.hud.el.hidden = true;
    this.view = make(this, params);
    this.layer.append(this.view.el);
    const first = this.view.el.querySelector('[data-autofocus]') || this.view.el.querySelector('.body [data-nav], .rows [data-nav], .gantry [data-nav]') || this.view.el.querySelector('[data-nav]');
    if (first) this.focus(first);
  }

  // standard page frame: title plate, back button, body, controller hints
  page(title, vi, body, { back, tail, over, foot } = {}) {
    const goBack = back || (() => this.show('home'));
    const el = h('div.screen', { class: over ? 'over' : '' },
      h('div.head', btn('Back', goBack), h('h2.plate', title), vi ? h('span.vi', vi) : null, h('div.tail', tail)),
      h('div.body', body),
      h('div.foot', h('span', h('b', 'D-pad'), 'move'), h('span', h('b', 'A / Enter'), 'select'), h('span', h('b', 'Esc'), 'back'), foot));
    return { el, back: goBack };
  }

  focus(el, scroll = true) {
    if (!el || el === this.focused) return;
    this.focused?.classList.remove('f');
    this.focused = el; el.classList.add('f');
    el.focus?.({ preventScroll: true });
    if (scroll) el.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
    el.onfocused?.();
  }

  nav(action, src) {
    // keyboard can arrive twice (our listener and input.js): drop the echo
    const now = performance.now(), l = this.last;
    if (l.a === action && l.src !== src && now - l.t < 120) return;
    l.a = action; l.src = src; l.t = now;
    if (this.screen === 'hud') {
      if (action === 'back') { this.emit('pause'); this.show('pause'); }
      else if (action === 'confirm' && !this.ctx.missions?.quiz) this.hud.why(); // during a quiz the same button answers it
      return;
    }
    if (!this.blocking) return;
    this.ctx.audio?.menu?.(action);
    if (this.view?.keys?.[action]) return this.view.keys[action]();
    if (action === 'back') return this.view.back?.();
    const cur = this.focused;
    if (!cur || !cur.isConnected) return this.focus(this.layer.querySelector('[data-nav]'));
    if (action === 'confirm') return cur.click();
    if ((action === 'left' || action === 'right') && cur.lr) return cur.lr(action === 'left' ? -1 : 1);
    this.move(cur, action);
  }

  move(cur, dir) {
    const c = cur.getBoundingClientRect();
    const vert = dir === 'up' || dir === 'down', sign = dir === 'up' || dir === 'left' ? -1 : 1;
    let best = null, bs = Infinity, wrap = null, ws = Infinity;
    for (const n of this.layer.querySelectorAll('[data-nav]')) {
      if (n === cur || n.disabled || !n.offsetParent) continue;
      const r = n.getBoundingClientRect();
      const d = sign * (vert ? (r.top + r.bottom - c.top - c.bottom) / 2 : (r.left + r.right - c.left - c.right) / 2);
      const gap = vert ? Math.max(0, r.left - c.right, c.left - r.right) : Math.max(0, r.top - c.bottom, c.top - r.bottom);
      const off = vert ? Math.abs(r.left - c.left) : Math.abs(r.top - c.top);
      if (d > 4) { const s = d + gap * 4 + off * .1; if (s < bs) { bs = s; best = n; } }
      else if (vert && d < -4 && d + gap * 4 < ws) { ws = d + gap * 4; wrap = n; }
    }
    if (vert && !best && this.scrollText(sign)) return;
    this.focus(best || wrap || cur);
  }
  // panels of plain text have nothing to focus: at the end of the list up/down scrolls them
  scrollText(sign) {
    for (const s of this.layer.querySelectorAll('.scroll')) {
      if (s.querySelector('[data-nav]') || s.scrollHeight <= s.clientHeight + 4) continue;
      const y = s.scrollTop; s.scrollTop += sign * s.clientHeight * .6;
      if (Math.abs(s.scrollTop - y) > 1) return true;
    }
    return false;
  }

  toast(text, kind) { this.hud.toast(text, kind); }
  progress(p, label) { this.view?.progress?.(p, label); }
  update(dt) {
    if (this.screen === 'hud') this.hud.update(dt);
    else this.view?.update?.(dt);
  }

  dispose() {
    this.view?.dispose?.();
    removeEventListener('keydown', this.onKey);
    this.off.forEach((f) => f?.()); this.hud.dispose();
    this.root.remove();
  }
}
