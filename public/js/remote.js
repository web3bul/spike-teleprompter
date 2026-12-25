// Turns Bluetooth remote input (keyboard or game controller signals) into app actions.
export const ACTIONS = [
  ['play', 'Play / pause'], ['faster', 'Faster'], ['slower', 'Slower'],
  ['back', 'Back a paragraph'], ['forward', 'Forward a paragraph'],
  ['restart', 'Restart from top'], ['mirror', 'Mirror on / off'],
  ['bigger', 'Bigger text'], ['smaller', 'Smaller text'],
  ['controls', 'Show / hide controls'],
];

// Button layout for the Ulanzi (MOCUTE-052) remote; the stick uses the arrow defaults below.
export const ULANZI = [
  ['OK', 'play', 'the OK trigger on the front'], ['X', 'mirror', 'X'], ['Y', 'bigger', 'Y'],
  ['A', 'smaller', 'A'], ['B', 'restart', 'B'], ['Menu', 'controls', 'the menu button (three lines)'],
];

export const DEFAULT_KEYS = {
  'key:Space': 'play', 'key:Enter': 'play', 'key:NumpadEnter': 'play', 'key:MediaPlayPause': 'play',
  'key:ArrowUp': 'faster', 'key:ArrowDown': 'slower', 'key:ArrowLeft': 'back', 'key:ArrowRight': 'forward',
  'key:PageUp': 'back', 'key:PageDown': 'forward', 'key:Home': 'restart',
  'pad:0': 'play', 'pad:1': 'mirror', 'pad:9': 'restart',
  'pad:12': 'faster', 'pad:13': 'slower', 'pad:14': 'back', 'pad:15': 'forward',
  'axis:1-': 'faster', 'axis:1+': 'slower', 'axis:0-': 'back', 'axis:0+': 'forward',
};

const known = (v) => v && v !== 'Unidentified';
export function keySignal(e) {
  return `key:${known(e.code) ? e.code : known(e.key) ? e.key : `#${e.keyCode || 0}`}`;
}

// iCade remotes type one letter on press and another on release. The Ulanzi remote in GAME mode
// also types an arrow with each stick move, and 1 / 2 alongside one button's press / release.
const STICK = { 'key:KeyW': 'key:ArrowUp', 'key:KeyD': 'key:ArrowRight', 'key:KeyX': 'key:ArrowDown', 'key:KeyA': 'key:ArrowLeft' };
const IGNORED = new Set([...'ECZQTRFNMPGV'].map((c) => `key:Key${c}`).concat('key:Digit1', 'key:Digit2'));

/** Reduces raw key signals to one signal per physical press; returns null for anything to skip. */
export class Decoder {
  last = { raw: '', signal: '', at: -Infinity };
  read(raw, now = performance.now()) {
    if (IGNORED.has(raw)) return null;
    const signal = STICK[raw] || raw;
    const { last } = this;
    if (signal === last.signal && raw !== last.raw && now - last.at < 80) return null;
    this.last = { raw, signal, at: now };
    return signal;
  }
}

/** Updates buttons learned before the decoder existed. */
export function migrate(bindings) {
  return Object.fromEntries(Object.entries(bindings).flatMap(([k, action]) => {
    const [raw, presses] = k.split('|');
    return IGNORED.has(raw) ? [] : [[`${STICK[raw] || raw}|${presses}`, action]];
  }));
}

/** Asks for each named button in turn, then hands back the finished layout. */
export class Setup {
  constructor(steps, onDone) { Object.assign(this, { steps, onDone, i: 0, bindings: {}, names: {}, note: '' }); }
  get step() { return this.steps[this.i]; }
  press(signal) {
    if (!this.step) return;
    if (/^(key:Arrow|axis:)/.test(signal)) { this.note = 'That was the stick, which is already set up.'; return; }
    if (this.names[signal]) {
      this.note = `That is the same signal as ${this.names[signal]}. If every button does this, slide the side switch to GAME.`;
      return;
    }
    const [name, action] = this.step;
    this.bindings[`${signal}|1`] = action;
    this.names[signal] = name;
    this.next();
  }
  next() {
    this.note = '';
    this.i += 1;
    if (!this.step) this.onDone(this.bindings, this.names);
  }
}

export function label(signal, names = {}) {
  if (names[signal]) return names[signal];
  const [kind, id] = [signal.slice(0, signal.indexOf(':')), signal.slice(signal.indexOf(':') + 1)];
  if (kind === 'pad') return `Controller ${id}`;
  if (kind === 'axis') return `Stick ${id}`;
  return id.replace(/^Key(?=.$)/, '').replace(/^Arrow/, 'Arrow ').replace(/^Page/, 'Page ');
}

/** Maps presses to actions. Only waits for a second press when that button has a double-press action. */
export class Dispatcher {
  constructor(getBindings, onAction, wait = 320) {
    Object.assign(this, { getBindings, onAction, wait, pending: null });
  }
  lookup(signal, presses) {
    return this.getBindings()[`${signal}|${presses}`] || (presses === 1 ? DEFAULT_KEYS[signal] : undefined);
  }
  handles(signal) { return !!(this.lookup(signal, 1) || this.lookup(signal, 2)); }
  press(signal, repeat = false) {
    const double = this.lookup(signal, 2);
    const single = this.lookup(signal, 1);
    if (repeat) {
      if (!double && ['faster', 'slower', 'bigger', 'smaller'].includes(single)) this.onAction(single);
      return;
    }
    if (this.pending) {
      const p = this.pending;
      this.cancel();
      if (p.signal === signal) { this.onAction(double); return; }
      if (p.single) this.onAction(p.single);
    }
    if (!double) { if (single) this.onAction(single); return; }
    this.pending = { signal, single, timer: setTimeout(() => {
      this.pending = null;
      if (single) this.onAction(single);
    }, this.wait) };
  }
  cancel() { if (this.pending) clearTimeout(this.pending.timer); this.pending = null; }
}

/** Waits for one press or double press of a single button, for "Learn my remote". */
export class Learner {
  constructor(done, wait = 450) { Object.assign(this, { done, wait, signal: null, timer: 0 }); }
  press(signal) {
    if (!this.signal) {
      this.signal = signal;
      this.timer = setTimeout(() => this.done(signal, 1), this.wait);
    } else if (signal === this.signal) { // other signals here are usually a button's "release" code
      clearTimeout(this.timer);
      this.done(signal, 2);
    }
  }
  cancel() { clearTimeout(this.timer); }
}

export function bind(bindings, action, signal, presses) {
  const next = Object.fromEntries(Object.entries(bindings).filter(([, a]) => a !== action));
  next[`${signal}|${presses}`] = action;
  return next;
}

/** Reads controller buttons and sticks; the browser gives no events for these. */
export class PadReader {
  constructor(onSignal, getPads = () => navigator.getGamepads?.() || []) {
    Object.assign(this, { onSignal, getPads, held: new Set() });
  }
  poll() {
    const now = new Set();
    let pads = [];
    try { pads = [...this.getPads()]; } catch { return; }
    for (const pad of pads) {
      if (!pad) continue;
      const add = (s) => {
        now.add(`${pad.index}/${s}`);
        if (!this.held.has(`${pad.index}/${s}`)) this.onSignal(s);
      };
      pad.buttons.forEach((b, i) => { if (b.pressed) add(`pad:${i}`); });
      pad.axes.slice(0, 4).forEach((v, i) => { if (Math.abs(v) > 0.6) add(`axis:${i}${v > 0 ? '+' : '-'}`); });
    }
    this.held = now;
  }
}
