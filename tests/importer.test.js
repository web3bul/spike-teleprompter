import test from 'node:test';
import assert from 'node:assert/strict';
import { decodeText, joinLines, toLines, readFile } from '../public/js/importer.js';

const L = (text, y, right = 500, h = 12) => ({ text, y, right, h });
test('wrapped lines join, gaps and short endings split', () => {
  const page = [L('Big title', 760, 200, 24), L('This sentence wraps over', 700), L('two lines and ends here.', 686, 300),
    L('A second paragraph is well-', 672), L('known to everyone', 658), L('after a gap', 620)];
  assert.equal(joinLines([page]), 'Big title\n\nThis sentence wraps over two lines and ends here.\n\nA second paragraph is well-known to everyone\n\nafter a gap');
});
test('page numbers go, and a sentence continues across pages', () => {
  assert.equal(joinLines([[L('A sentence that keeps', 700), L('going over', 686), L('1', 30, 300)], [L('the page.', 700), L('Page 2 of 2', 30, 300)]]),
    'A sentence that keeps going over the page.');
});
test('fragments on one line are spaced correctly', () => {
  const it = (str, x, width, y = 700) => ({ str, width, height: 12, transform: [12, 0, 0, 12, x, y] });
  assert.equal(toLines([it('Hel', 10, 20), it('lo', 30, 10), it('world', 46, 30)])[0].text, 'Hello world');
});
test('text encodings', () => {
  assert.equal(decodeText(new TextEncoder().encode('Ẹ káàbọ̀')), 'Ẹ káàbọ̀');
  assert.equal(decodeText(new Uint8Array([0x63, 0x61, 0x66, 0xe9])), 'café');
  assert.equal(decodeText(new Uint8Array([0xff, 0xfe, 0x48, 0, 0x69, 0])), 'Hi');
});
test('unsupported and empty files explain themselves', async () => {
  await assert.rejects(readFile(new File(['x'], 'a.doc')), /docx or PDF/);
  await assert.rejects(readFile(new File(['x'], 'a.jpg')), /not supported/);
  await assert.rejects(readFile(new File(['  '], 'a.txt')), /No text/);
});
test('repeated headers and footers are left out', () => {
  const page = (body, n) => [L('My Company', 800, 90), L(body, 700), L(`script.pdf ${n}/2`, 20)];
  assert.equal(joinLines([page('First page.', 1), page('Second page.', 2)]), 'First page.\n\nSecond page.');
});
