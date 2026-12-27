'use strict';
// R1-32: each entry point that the project's own command names stands in a document of the kind `reference` or `use`.
const { describe, test } = require('node:test'), assert = require('assert');
const { claimed, node } = require('./claimed-project.js');
const { put, repository } = require('./documented-project.js');
const { names } = require('../core/documents.js');

const list = "console.error('looking');\nconsole.log(require('fs').readFileSync('names.txt', 'utf8'));\n";
const profile = { documents: [{ kinds: ['reference'], components: ['app'], paths: ['ref.md'] }, { kinds: ['develop'], components: ['app'], paths: ['dev.md'] }], entryPoints: [process.execPath, 'list.js'] };
const base = { 'list.js': list, 'names.txt': '--one\n--two\n', 'ref.md': 'Use `--one`.\n', 'dev.md': 'Here is --two.\n', 'code.txt': 'x' };

test('T1-32 a name counts only as a whole', () => {
  for (const [text, name, found] of [
    ['`--final`', '--final', true], ['--final.', '--final', true], ['--final-only', '--final', false], ['x--final', '--final', false], ['(wz check)', 'wz check', true],
    ['GET /users/{id}', '/users/{id}', true], ['/users/{id}/more', '/users/{id}', false], ['/api/users', '/users', false], ['a.b.c', 'a.b', false], ['a.b. Then', 'a.b', true], ['checked', 'check', false],
    ['`größe`', 'größe', true], ['größer', 'größe', false], ['NAME=1', 'NAME', true], ['MY_NAME', 'NAME', false], ['a: b', 'a', true], ['a:b', 'a', false], ['', 'a', false],
  ]) assert.equal(names(text, name), found, `${name} in ${text}`);
});

// One after the other: on Windows a controller stops everything that comes out of its process, so also the programs of a test beside it.
describe('T1-32', () => {
  test('T1-32 new, renamed and old names', async t => {
    const r = repository(t), start = r.commit(base), look = commit => r.run('wz.entry-points', profile, start, commit);
    const quiet = await look(r.commit({ 'code.txt': 'y' }));
    assert.deepEqual([quiet.result, quiet.notes], ['passed', ['old: entry points: "--two" is named in no document of the kind reference or use']], 'a document of another kind does not count');
    const added = await look(r.commit({ 'names.txt': '--one\n--two\n--three\n' }));
    assert.match(added.message, /^1 fault by this change: entry points: "--three" /);
    const renamed = await look(r.commit({ 'names.txt': '--uno\n--two\n' }));
    assert.match(renamed.message, /^1 fault by this change: entry points: "--uno" /);
    const good = await look(r.commit({ 'ref.md': 'Use `--uno` or --two.\n' }));
    assert.deepEqual([good.result, good.message, good.notes], ['passed', '2 entry points, each named in a document', []]);
    const text = await look(r.commit({ 'names.txt': '--one\n--two\n', 'ref.md': 'Nothing.\n' }));
    assert.match(text.message, /"--one"/, 'a text that is taken away is a fault of the change too');
  });

  test('T1-32 a command that fails, names nothing or is not there', async t => {
    const r = repository(t), start = r.commit(base);
    for (const [files, why] of [[{ 'list.js': 'console.log("--one"); process.exit(3);' }, /ended with 3$/], [{ 'list.js': '' }, /named nothing$/]]) {
      const x = await r.run('wz.entry-points', profile, start, r.commit(files));
      assert.deepEqual([x.result, x.reason], ['not_run', 'missing_need: entryPoints']); assert.match(x.message, why);
    }
    const none = await r.run('wz.entry-points', { ...profile, entryPoints: ['no-such-program-of-wizzed'] }, start, r.commit({ 'code.txt': 'z' }));
    assert.deepEqual([none.result, none.reason], ['not_run', 'missing_need: no-such-program-of-wizzed']);
    // The command is new with this change: what is missing cannot be told apart.
    const s = repository(t), first = s.commit({ ...base, 'list.js': 'process.exit(1);' }), x = await s.run('wz.entry-points', profile, first, s.commit({ 'list.js': list }));
    assert.equal(x.result, 'not_run'); assert.match(x.message, /--two\. Whether this is new cannot be told/);
  });

  // T1-31 has the project without the command.
  test('T1-32 the whole final check', async t => {
    const p = await claimed(t, [node('unit', '')], { change(q, at) { q.documents = profile.documents; q.entryPoints = profile.entryPoints; put(at, base); } }), quiet = await p.final();
    assert.deepEqual([quiet.exitCode, quiet.data.ready, quiet.data.notNamed], [0, true, []], JSON.stringify(quiet.errors));
    p.commit({ 'names.txt': '--one\n--two\n--three\n' });
    const bad = await p.final();
    assert.deepEqual([bad.exitCode, bad.data.ready], [1, false]); assert.match(bad.errors[0].message, /^wz\.entry-points: 1 fault by this change: .*"--three"/);
  });
});
