import test from 'node:test';
import assert from 'node:assert/strict';
import { Library, load, save, titleOf } from '../public/js/store.js';

function fake(limit = Infinity) {
  const m = new Map();
  return {
    get length() { return m.size; }, key: (i) => [...m.keys()][i], getItem: (k) => m.get(k) ?? null, removeItem: (k) => m.delete(k),
    setItem(k, v) { if (v.length > limit) throw new Error('full'); m.set(k, v); },
  };
}
test('the old single script moves into the library once, keeping settings', () => {
  const st = fake(); st.setItem('spike.v1', JSON.stringify({ script: 'My real script', wpm: 170, bindings: { 'key:KeyH|1': 'play' } }));
  const state = load(st); new Library(st).adopt(state);
  const again = load(st); const lib = new Library(st); lib.adopt(again);
  assert.deepEqual(lib.list().map((s) => s.text), ['My real script']);
  assert.equal(again.script, undefined); assert.equal(again.wpm, 170); assert.equal(again.bindings['key:KeyH|1'], 'play');
});
test('the old script is kept if the move cannot be saved', () => {
  const st = fake(400); const state = { script: 'x'.repeat(390) };
  st.setItem('spike.v1', JSON.stringify({ script: 'x'.repeat(380) }));
  new Library(st).adopt(state);
  assert.equal(load(st).script.length, 380);
});
test('new users get the sample, and deleting it does not bring it back', () => {
  const st = fake(); let state = load(st); let lib = new Library(st); lib.adopt(state);
  assert.equal(lib.list().length, 1); lib.remove(lib.list()[0].id);
  state = load(st); lib = new Library(st); lib.adopt(state);
  assert.equal(lib.list().length, 0);
});
test('scripts survive a restart, newest first, and one damaged entry is harmless', () => {
  const st = fake(); const lib = new Library(st);
  for (const [t, u] of [['a', 1], ['b', 3], ['c', 2]]) lib.put({ ...lib.create(t), updated: u });
  st.setItem('spike.script.bad', '{oops'); st.setItem('other', '1');
  assert.deepEqual(new Library(st).list().map((s) => s.text), ['b', 'c', 'a']);
});
test('search ignores capitals and accents and looks in the text', () => {
  const lib = new Library(fake()); lib.put(lib.create('Ẹ káàbọ̀ friends', 'Welcome')); lib.put(lib.create('Other'));
  assert.equal(lib.list('KAABO').length, 1); assert.equal(lib.list('welc').length, 1); assert.equal(lib.list('zzz').length, 0);
});
test('titles', () => {
  assert.equal(titleOf({ title: '', text: '\n  First line\nSecond' }), 'First line');
  assert.equal(titleOf({ title: 'Named', text: 'x' }), 'Named');
  assert.equal(titleOf({ title: ' ', text: ' ' }), 'Untitled script');
  assert.equal(titleOf({ title: '', text: 'w'.repeat(200) }).length, 70);
});
test('settings survive saving', () => { const st = fake(); save({ wpm: 90 }, st); assert.equal(load(st).wpm, 90); });
