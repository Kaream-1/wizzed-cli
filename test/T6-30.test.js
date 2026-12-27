'use strict';
// R6-30: missing translations, layouts that do not mirror, long text that is cut off, and mixed directions in one line.
const test = require('node:test'), assert = require('assert');
const { lacking, laid, planted, missed } = require('./interface-project.js');
const { compare } = require('../packs/interface/translations.js');

test('T6-30 the four planted defects of an Arabic page are found, and the clean application stays quiet', { skip: lacking() }, async t => {
  const look = await laid(t, ['browser']), ids = planted('R6-30', 'directions'), texts = planted('R6-30', 'translations');
  assert.equal(ids.length + texts.length, 4);
  const [bad, untranslated, clean, cleanTexts] = await Promise.all([look(ids, 'directions', ['/ar/', '/ar/books/1']), look(texts, 'translations'), look([], 'directions'), look([], 'translations')]);
  assert.deepEqual([missed(ids, bad.text), bad.code], [[], 1], bad.text);
  assert.deepEqual([missed(texts, untranslated.text), untranslated.code], [[], 1], untranslated.text);
  for (const r of [clean, cleanTexts]) assert.deepEqual([r.code, /^fault:/m.test(r.text)], [0, false], r.text);
});

test('T6-30 translations: what is missing, empty, left in the original, or lost a value', () => {
  const says = (from, to) => compare(from, to, 'ar').faults.map(f => f.replace(/^ar: /, ''));
  assert.deepEqual(says({ a: 'One two', b: { c: 'Three' } }, { a: 'واحد اثنان', b: { c: 'ثلاثة' } }), []);
  assert.deepEqual(says({ a: 'One two', b: { c: 'Three' } }, { a: '', b: {} }), ['a is empty', 'b.c is missing']);
  assert.deepEqual(says({ a: 'Find a book', b: 'OK' }, { a: 'Find a book', b: 'OK' }), ['a is not translated: "Find a book"'], 'one short word may be the same');
  assert.match(says({ a: 'Hello {name}' }, { a: 'مرحبا' })[0], /a has other places for values/);
  // Arabic has more forms of the plural than English, and they need not hold the number.
  assert.deepEqual(says({ n: { one: '{count} book', other: '{count} books' } }, { n: { zero: 'لا كتب', one: 'كتاب واحد', two: 'كتابان', few: '{count} كتب', many: '{count} كتابًا', other: '{count} كتاب' } }), []);
  assert.deepEqual(says({ n: { one: '{count} book', other: '{count} books' } }, { n: { one: 'كتاب' } }), ['n.other is missing']);
});
