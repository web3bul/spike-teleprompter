import test from 'node:test';
import assert from 'node:assert/strict';
import { Decoder, Setup, ULANZI, migrate, Dispatcher, Learner, PadReader, bind, keySignal } from '../public/js/remote.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const rig = (bindings) => { const out = []; return [new Dispatcher(() => bindings, (a) => out.push(a), 30), out]; };

test('default buttons act at once', () => {
  const [d, out] = rig({}); d.press('key:Space'); d.press('key:ArrowUp');
  assert.deepEqual(out, ['play', 'faster']);
});
test('a learned button overrides the default', () => {
  const [d, out] = rig({ 'key:Space|1': 'mirror' }); d.press('key:Space');
  assert.deepEqual(out, ['mirror']);
});
test('single and double press on one button', async () => {
  const [d, out] = rig({ 'key:Enter|2': 'mirror' });
  d.press('key:Enter'); d.press('key:Enter'); await sleep(50);
  assert.deepEqual(out, ['mirror']);
  d.press('key:Enter'); await sleep(50);
  assert.deepEqual(out, ['mirror', 'play']);
});
test('a different button does not swallow a waiting single press', () => {
  const [d, out] = rig({ 'key:Enter|2': 'mirror' }); d.press('key:Enter'); d.press('key:ArrowUp');
  assert.deepEqual(out, ['play', 'faster']);
});
test('holding a button repeats speed but never play', () => {
  const [d, out] = rig({}); d.press('key:Space', true); d.press('key:ArrowUp', true);
  assert.deepEqual(out, ['faster']);
});
test('learning ignores release codes and detects double press', async () => {
  const got = [];
  const a = new Learner((...r) => got.push(r), 20); a.press('key:KeyW'); a.press('key:KeyE'); await sleep(40);
  const b = new Learner((...r) => got.push(r), 20); b.press('key:KeyW'); b.press('key:KeyW'); await sleep(40);
  assert.deepEqual(got, [['key:KeyW', 1], ['key:KeyW', 2]]);
});
test('rebinding replaces the old button', () => {
  assert.deepEqual(bind({ 'key:a|1': 'play', 'key:b|1': 'mirror' }, 'play', 'key:b', 1), { 'key:b|1': 'play' });
});
test('unnamed keys still get a stable signal', () => {
  assert.equal(keySignal({ code: '', key: 'Unidentified', keyCode: 175 }), 'key:#175');
});
test('controller fires once per press', () => {
  const out = []; let pressed = true;
  const r = new PadReader((s) => out.push(s), () => [null, { index: 1, buttons: [{ pressed }], axes: [0, -1] }]);
  r.poll(); r.poll(); pressed = false; r.poll(); pressed = true; r.poll();
  assert.deepEqual(out, ['pad:0', 'axis:1-', 'pad:0']);
});

// Exact order captured from the user's Ulanzi remote in GAME mode.
const CAPTURE = 'KeyH Digit1 KeyR Digit2 KeyW ArrowUp KeyE KeyD ArrowRight KeyC KeyX ArrowDown KeyZ KeyA ArrowLeft KeyQ KeyJ KeyN KeyO KeyG KeyY KeyT KeyU KeyF KeyK KeyP KeyL KeyV'.split(' ');
test('real remote capture becomes one signal per press', () => {
  const d = new Decoder(); let t = 0;
  assert.deepEqual(CAPTURE.map((c) => d.read(`key:${c}`, t += 20)).filter(Boolean),
    ['KeyH', 'ArrowUp', 'ArrowRight', 'ArrowDown', 'ArrowLeft', 'KeyJ', 'KeyO', 'KeyY', 'KeyU', 'KeyK', 'KeyL'].map((c) => `key:${c}`));
});
test('fast repeated stick moves each count', () => {
  const d = new Decoder(); const out = [];
  for (const t of [0, 150, 300]) for (const [k, dt] of [['W', 0], ['E', 60]]) {
    out.push(d.read(`key:Key${k}`, t + dt)); if (k === 'W') out.push(d.read('key:ArrowUp', t + 5));
  }
  assert.equal(out.filter(Boolean).length, 3);
});
test('guided setup rejects the stick and duplicates, and can skip', () => {
  let got; const s = new Setup(ULANZI, (b, n) => { got = [b, n]; });
  s.press('key:ArrowUp'); assert.equal(s.i, 0);
  s.press('key:KeyH'); s.press('key:KeyH'); assert.equal(s.i, 1); assert.match(s.note, /GAME/);
  s.press('key:KeyJ'); s.next(); s.press('key:KeyO'); s.press('key:KeyY'); s.press('key:KeyU');
  assert.deepEqual(got[0], { 'key:KeyH|1': 'play', 'key:KeyJ|1': 'mirror', 'key:KeyO|1': 'smaller', 'key:KeyY|1': 'restart', 'key:KeyU|1': 'controls' });
  assert.equal(got[1]['key:KeyO'], 'A');
});
test('older learned buttons are converted', () => {
  assert.deepEqual(migrate({ 'key:KeyW|2': 'mirror', 'key:KeyR|1': 'play', 'key:KeyH|1': 'play' }), { 'key:ArrowUp|2': 'mirror', 'key:KeyH|1': 'play' });
});
