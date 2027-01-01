'use strict';
// The cases and right answers of the comparison for R2-42 (Spec 02, section 7.3): see skill-cases.js.
const { test } = require('node:test'), assert = require('assert');
const path = require('path');
const { root } = require('./helpers.js');
const CASE = path.join(root, 'test', 'skills', 'impact'), { say, LINES, START, answersOf, named } = require(path.join(CASE, 'right.js')), prompts = require(path.join(CASE, 'prompts.json'));
require('./skill-cases.js')('impact');

test('impact cases: the two prompts differ only in the list of users, and the list names the files that count', () => {
  const TITLE = 'Files and tests that use these paths';
  for (const [id, p] of Object.entries(prompts)) {
    const [before, rest] = p.with.split(`\n## ${TITLE}\n`), after = rest.indexOf('\n## '), list = rest.slice(0, after < 0 ? undefined : after);
    assert.equal(before + (after < 0 ? '' : rest.slice(after)), p.without, id);
    assert.ok(list.split('\n').filter(l => / uses src\//.test(l)).length >= 1, id);
  }
});

test('impact cases: no command crashes before a package, and each place is an answer', async () => {
  for (const line of LINES) assert.doesNotMatch(await say(START, line), /^crash/, line);
  for (const id of Object.keys(prompts)) assert.deepEqual(named(id).filter(p => !answersOf(id).includes(p)), []);
});

test('impact cases: a gain needs fewer missed places or less usage, and no worse answer', () => {
  const { compare } = require(path.join(CASE, 'report.js')), ids = ['a', 'b', 'c', 'd', 'e', 'f'];
  // `missed`: how many sessions of a side miss the place of their package, the first rounds of each package first.
  const trial = (own, without = {}) => ({ rounds: 3, runs: [['without', without], ['own', own]].flatMap(([text, x]) => { let n = 0; return [1, 2, 3].flatMap(round => ids.map(id => ({ text, case: id, round, seconds: 1, usage: { input: x.usage ?? 100, cached: 1000, output: 20 }, met: { [`${id}-k`]: n++ >= (x.missed ?? 0), [`${id}-other`]: true } }))); }) });
  const said = (...sides) => { const c = compare(trial(...sides), () => ['k']); return [c.gain, c.worse.length, c.fewer, c.usage]; };
  assert.deepEqual(said({}), [false, 0, false, false]);
  assert.deepEqual(said({ missed: 2 }, { missed: 5 }), [true, 0, true, false]); assert.deepEqual(said({ missed: 3 }, { missed: 5 }), [false, 0, false, false]);
  assert.deepEqual(said({ usage: 70 }), [true, 0, false, true]); assert.deepEqual(said({ usage: 71 }), [false, 0, false, false]);
  assert.deepEqual(said({ usage: 70, missed: 1 }), [false, 0, false, false]); assert.deepEqual(said({ usage: 70, missed: 7 }, { missed: 6 }), [false, 1, false, false]);
  const some = trial({ missed: 0 }, { missed: 6 }); some.runs.pop();
  assert.equal(compare(some, () => ['k']).gain, null);
});
