import test from 'node:test';
import assert from 'node:assert/strict';
import { Library } from '../public/js/store.js';
import { applyRestore, backupName, buildBackup, parseBackup, planRestore } from '../public/js/backup.js';

function fake(max = Infinity) {
  const m = new Map();
  return { get length() { return m.size; }, key: (i) => [...m.keys()][i], getItem: (k) => m.get(k) ?? null, removeItem: (k) => m.delete(k),
    setItem(k, v) { if (m.size >= max && !m.has(k)) throw new Error('full'); m.set(k, v); } };
}
const settings = { wpm: 150, size: 48, flipX: false, flipY: true, countdown: 5, capture: false, bindings: { 'key:KeyH|1': 'play' }, names: { 'key:KeyH': 'OK' } };
const filled = () => { const lib = new Library(fake()); lib.put({ id: 'a1', title: 'Ẹ káàbọ̀', text: 'One\n\n“two”', updated: 5 }); lib.put({ id: 'b2', title: '', text: 'Second', updated: 9 }); return lib; };

test('a new phone gets every script and setting back exactly', () => {
  const from = filled(); const b = parseBackup(buildBackup(from, { ...settings, lastBackup: 1, library: true }));
  const to = new Library(fake()); assert.ok(applyRestore(to, planRestore(to, b.scripts)));
  assert.deepEqual(new Library(to.storage).list(), from.list()); assert.deepEqual(b.settings, settings);
});
test('restoring never overwrites, and repeating it adds nothing', () => {
  const lib = filled(); const b = parseBackup(buildBackup(lib, settings));
  lib.put({ ...lib.scripts.get('a1'), text: 'Edited since' });
  let plan = planRestore(lib, b.scripts); assert.deepEqual([plan.add.length, plan.copies.length, plan.same], [0, 1, 1]);
  applyRestore(lib, plan);
  assert.equal(lib.scripts.get('a1').text, 'Edited since'); assert.ok(lib.list().some((s) => s.title === 'Ẹ káàbọ̀ (backup)' && s.text.startsWith('One')));
  plan = planRestore(lib, b.scripts); assert.deepEqual([plan.add.length, plan.copies.length, plan.same], [0, 0, 2]);
});
test('running out of space leaves the library as it was', () => {
  const b = parseBackup(buildBackup(filled(), settings)); const lib = new Library(fake(2)); lib.put(lib.create('mine'));
  assert.equal(applyRestore(lib, planRestore(lib, b.scripts)), false);
  assert.deepEqual(new Library(lib.storage).list().map((s) => s.text), ['mine']);
});
test('wrong, damaged and newer files are refused', () => {
  for (const t of ['', 'hello', '[]', 'null', '{"app":"other","scripts":[]}', buildBackup(filled(), settings).slice(0, 200)]) assert.throws(() => parseBackup(t), /not a BullCue backup/);
  assert.throws(() => parseBackup('{"app":"spike-teleprompter","version":2,"scripts":[]}'), /newer version/);
});
test('odd values in a file are dropped or corrected', () => {
  const b = parseBackup(JSON.stringify({ app: 'spike-teleprompter', version: 1, created: 'x',
    settings: { wpm: 9999, size: 'big', flipX: 'yes', countdown: 4, bindings: { 'key:A|1': 'explode', 'key:B|2': 'mirror' }, extra: 1 },
    scripts: [{ id: '../x', text: 'ok' }, { id: 'z', text: 7 }, null, { id: 'e', title: '', text: ' ' }] }));
  assert.deepEqual(b.settings, { wpm: 300, bindings: { 'key:B|2': 'mirror' } }); assert.equal(b.created, null);
  assert.equal(b.scripts.length, 1); assert.equal(planRestore(new Library(fake()), b.scripts).add[0].id.length > 5, true);
});
test('file name', () => assert.equal(backupName(new Date(2026, 0, 5, 9, 7)), 'bullcue-backup-2026-01-05-0907.json'));
test('a backup made before the rename still restores', () => {
  const b = parseBackup('{"app":"spike-teleprompter","version":1,"created":"2026-12-26T00:16:00Z","settings":{"wpm":140},"scripts":[{"id":"abc","title":"T","text":"Old","updated":5}]}');
  assert.equal(b.scripts[0].text, 'Old'); assert.equal(b.settings.wpm, 140);
});
