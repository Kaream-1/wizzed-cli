'use strict';
// R6-04: keyboard, contrast, names of controls and small screens against WCAG 2.2, and never a claim of full conformance.
const test = require('node:test'), assert = require('assert');
const { lacking, laid, planted, missed } = require('./interface-project.js');
const { judgeWalk } = require('../packs/interface/check.js');

const NO_CLAIM = /no statement that the pages conform to WCAG 2\.2/;

test('T6-04 ten planted problems are found, a clean application stays quiet, and no run claims conformance', { skip: lacking() }, async t => {
  const look = await laid(t, ['browser']), all = planted('R6-04', 'accessibility');
  assert.equal(all.length, 10);
  // The trap holds the focus in the first field, so what comes after it is never reached. It stands alone.
  const others = all.filter(id => id !== 'keyboard-trap');
  const [many, trap, clean] = await Promise.all([look(others, 'accessibility', ['/en/', '/en/books/1']), look(['keyboard-trap'], 'accessibility', ['/en/']), look([], 'accessibility')]);
  assert.deepEqual([missed(others, many.text), many.code], [[], 1], many.text);
  assert.deepEqual([missed(['keyboard-trap'], trap.text), trap.code], [[], 1], trap.text);
  assert.equal(clean.code, 0, clean.text);
  assert.doesNotMatch(clean.text, /^fault:/m);
  for (const r of [many, trap, clean]) assert.match(r.text, NO_CLAIM);
});

test('T6-04 the walk with the keyboard: going round is no trap, staying in a part is one', () => {
  const at = (n, shown = true) => ({ at: n, name: `button ${n}`, shown }), round = [0, 1, 2, 3].map(n => at(n));
  assert.deepEqual(judgeWalk([...round, null, ...round], { count: 4 }), []);
  assert.deepEqual(judgeWalk([...round, ...round], { count: 4 }), [], 'without a place outside the page');
  assert.deepEqual(judgeWalk([at(0), ...Array(9).fill(at(1))], { count: 4 }), ['the keyboard cannot leave button 1: 2 of 4 places are reached']);
  assert.deepEqual(judgeWalk([at(0), at(1, false), at(2), at(3)], { count: 4 }), ['the focus cannot be seen on button 1']);
});
