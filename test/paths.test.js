'use strict';
// Spec 01, section 4.5: path patterns.
const test = require('node:test'), assert = require('assert');
const { matches } = require('../core/paths.js');

const table = [
  // pattern, paths that match, paths that do not
  ['README.md', ['README.md'], ['readme.md', 'docs/README.md', 'README.md.bak', 'READMEXmd']],
  ['*.md', ['a.md', '.md', '.hidden.md'], ['docs/a.md', 'a.mdx']],
  ['src/*', ['src/a.js', 'src/.env'], ['src', 'src/a/b.js', 'other/src/a.js']],
  ['src/*.js', ['src/a.js'], ['src/a.jsx', 'src/lib/a.js', 'Src/a.js']],
  ['src/**', ['src/a.js', 'src/a/b/c.js', 'src/.git/x'], ['src', 'srcs/a.js', 'lib/src/a.js']],
  ['**', ['a', 'a/b/c', '.github/x.yml'], []],
  ['**/*.sql', ['a.sql', 'db/a.sql', 'db/x/y/a.sql'], ['a.sql.txt', 'a.sql/b']],
  ['**/test/**', ['test/a', 'x/test/a', 'x/y/test/a/b'], ['test', 'mytest/a', 'x/testing/a']],
  ['a/**/b', ['a/b', 'a/x/b', 'a/x/y/b'], ['ab', 'a/xb', 'xa/b']],
  ['a/**/**/b', ['a/b', 'a/x/b'], ['a/bb']],
  ['a**b', ['ab', 'axb', 'a/x/b'], ['a/x/bc']],
  ['file?.txt', ['file1.txt', 'fileä.txt', 'file測.txt', 'file😀.txt'], ['file.txt', 'file12.txt', 'file/.txt']],
  ['a+(b)[c]{d}$^|.x', ['a+(b)[c]{d}$^|.x'], ['aab.x', 'a+(b)c{d}$^|.x']],
  ['Größe und Maß/*', ['Größe und Maß/a b.txt'], ['Grösse und Maß/a']],
];

test('path patterns: the table has at least 30 cases', () => {
  assert.ok(table.reduce((n, [, yes, no]) => n + yes.length + no.length, 0) >= 30);
});
for (const [pattern, yes, no] of table) {
  test(`path patterns: ${pattern}`, () => {
    for (const p of yes) assert.equal(matches(pattern, p), true, `${p} must match`);
    for (const p of no) assert.equal(matches(pattern, p), false, `${p} must not match`);
  });
}
