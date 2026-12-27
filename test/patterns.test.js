'use strict';
// Whether one path pattern lies inside others (core/patterns.js). The border of a mandate depends on it.
const test = require('node:test'), assert = require('assert');
const { covers, steps, rest, next } = require('../core/patterns.js');
const { matches } = require('../core/paths.js');

test('patterns: what lies inside and what does not', () => {
  for (const [outer, inner, wanted] of [
    [['src/**'], 'src/a/*.js', true], [['src/**'], 'src/**', true], [['src/*'], 'src/**', false], [['src/**'], 'src', false], [['src/**'], 'srcs/a', false],
    [['src/a/**'], 'src/**/x', false], [['src/**/x'], 'src/a/x', true], [['src/**/x'], 'src/x', true], [['a/*'], 'a/?', true], [['a/?'], 'a/*', false],
    [['**'], 'any/**/thing.?', true], [['a/**'], '**', false], [['*.js'], 'a/b.js', false], [['**/*.js'], 'b.js', true],
    // Only both together hold it.
    [['a/*', 'a/*/**'], 'a/**', true], [['a/*'], 'a/**', false], [[], 'a', false],
    // Signs that mean something in other languages mean nothing here, and no letter is special.
    [['a.c'], 'abc', false], [['a/[x]'], 'a/x', false], [['Prüfung/**'], 'Prüfung/ملف', true], [['a/\u{1F600}'], 'a/?', false], [['a/?'], 'a/\u{1F600}', true],
  ]) assert.equal(covers(outer, inner), wanted, `${JSON.stringify(outer)} ${inner}`);
});

// The same small patterns against the same small paths: the two readings of a pattern must agree, and so must "inside".
test('patterns: agrees with paths.js for every small case', () => {
  const parts = ['a', 'b', '*', '**', '?', 'a*'], patterns = [...parts, ...parts.flatMap(x => parts.map(y => `${x}/${y}`)), ...parts.flatMap(x => [`a/${x}/b`, `**/${x}/a`, `${x}/**/b`])];
  const names = ['a', 'b', 'ab', 'c'], paths = [...names, ...names.flatMap(x => names.map(y => `${x}/${y}`)), ...names.flatMap(x => names.flatMap(y => names.map(z => `${x}/${y}/${z}`)))];
  const read = (pattern, path) => { const s = steps(pattern); let at = rest(s, [0]); for (const c of path) at = next(s, at, c); return at.has(s.length); };
  for (const p of patterns) for (const x of paths) assert.equal(read(p, x), matches(p, x), `${p} ${x}`);
  let inside = 0;
  for (const outer of patterns) for (const inner of patterns) if (covers([outer], inner)) {
    inside++;
    for (const x of paths) assert.ok(!matches(inner, x) || matches(outer, x), `${inner} in ${outer}: ${x}`);
  }
  assert.ok(inside > patterns.length);
});

test('patterns: a pattern made to take long is not inside, and the answer comes soon', () => {
  const start = Date.now();
  assert.equal(covers([`**a${'?'.repeat(40)}`], '**'), false);
  assert.equal(covers([`**/a${'?'.repeat(30)}`, `**/b${'?'.repeat(30)}`], `**/?${'*?'.repeat(30)}`), false);
  // Inside, but only after more steps than are allowed: refused and not waited for.
  assert.equal(covers([`**a${'?'.repeat(30)}`, '**'], '**'), false);
  assert.ok(Date.now() - start < 20_000);
});
