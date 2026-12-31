'use strict';
// The cases and right answers of the comparison for R4-66 (Spec 02, section 7.3): see skill-cases.js.
const { test } = require('node:test'), assert = require('assert');
const fs = require('fs'), path = require('path');
const { root } = require('./helpers.js');
const CASE = path.join(root, 'test', 'skills', 'places'), { judge, BEFORE, rest } = require(path.join(CASE, 'right.js'));
require('./skill-cases.js')('places');

test('places cases: the two texts differ only in the sentences about --where and --errors', () => {
  const [plain, own] = ['plain', 'with'].map(n => fs.readFileSync(path.join(CASE, 'texts', n, 'SKILL.md'), 'utf8').replaceAll('\r\n', '\n').split('\n'));
  assert.equal(plain.length, own.length);
  const other = plain.map((line, i) => [line, own[i]]).filter(([a, b]) => a !== b);
  assert.deepEqual(other.map(([, b]) => /--where|--errors/.exec(b)?.[0]), ['--where', '--errors']);
  for (const [a, b] of other) assert.equal(b.replace(/ In TypeScript and JavaScript `\{wz\}.*$| `\{wz\} check --errors`.*?files\./, ''), a);
});

test('places cases: the right answers know what the commands say before any package', async () => {
  const before = process.cwd();
  try { process.chdir(path.join(CASE, 'start', 'office')); await rest(); assert.ok(Object.keys(BEFORE).length > 20); assert.equal((await judge('low-contract')).ok, false); } finally { process.chdir(before); }
});

test('places cases: a gain needs fewer repairs or less usage, and no worse answer', () => {
  const { compare } = require(path.join(CASE, 'report.js')), ids = ['a', 'b', 'c', 'd', 'e', 'f'];
  // Every session of a side: how often its type check fails, what it uses, and whether it meets the answer of the first package.
  const trial = (own, without = {}) => ({ rounds: 3, runs: [['without', without], ['own', own]].flatMap(([text, x]) => ids.flatMap(id => [1, 2, 3].map(round => ({ text, case: id, round, seconds: 1, usage: { input: x.usage ?? 100, cached: 1000, output: 20 }, met: { [`${id}-k`]: !(id === 'a' && round <= (x.missed ?? 0)) }, failed: x.failed ?? 1 })))) });
  const said = (...sides) => { const c = compare(trial(...sides), r => ({ types: Array(r.failed).fill({ code: 2 }).concat({ code: 0 }), wz: [] })); return [c.gain, c.worse, c.repairs, c.usage]; };
  assert.deepEqual(said({}), [false, [], false, false]);
  assert.deepEqual(said({ failed: 0 }), [true, [], true, false]);
  assert.deepEqual(said({ usage: 70 }), [true, [], false, true]); assert.deepEqual(said({ usage: 71 }), [false, [], false, false]);
  assert.deepEqual(said({ failed: 0, missed: 1 }), [true, [], true, false]); assert.deepEqual(said({ failed: 0, missed: 2 }), [false, ['a-k'], true, false]);
  assert.deepEqual(said({ missed: 2 }, { missed: 2 }), [false, [], false, false]);
  const some = trial({ failed: 0 }); some.runs.pop();
  assert.equal(compare(some, () => ({ types: [], wz: [] })).gain, null);
});
