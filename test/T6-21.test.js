'use strict';
// R6-21: the search in the own code is measured on weaknesses that are known: found, missed, false alarms.
const test = require('node:test'), assert = require('assert');
const fs = require('fs'), path = require('path');
const { spawnSync } = require('child_process');
const { git, tempFolder } = require('./helpers.js');
const { changed, run, looks, planted } = require('./changed-project.js');
const { real } = require('./real-engines.js');
const { judge, filesOf } = require('../packs/security/code.js');
const { languageOf, split, together } = require('../packs/security/rules.js');
const { MARK, measure } = require('../engines/cases/code-weaknesses.js');

const RULE = (id, more = '') => `  - id: ${id}\n    languages: [javascript]\n    message: m\n    metadata:\n      category: security\n${more}`;
const ID = 'code-weaknesses';

// One engine for all three: to unpack it and to look at its files takes longer than the searches.
test('T6-21 with the real engine', { skip: real.skip }, async t => {
  const engine = await real.given(t, [ID]);
  await t.test('the planted weaknesses in nine kinds of files: the mark is reached', async s => {
    const given = JSON.parse(engine.WZ_ENGINES)[ID], makers = path.join(path.dirname(given.words[0]), '..', 'rules');
    const start = (words, { env }) => { const r = spawnSync(given.words[0], words, { env: { ...given.env, ...env }, encoding: 'utf8', windowsHide: true, maxBuffer: 1e9 }); assert.equal(r.status, 0, r.stderr); return r.stdout; };
    const all = measure(start, tempFolder(s), makers);
    s.diagnostic(`found ${all.weak.length} and ${all.other.length} in another form, false alarms ${all.sound.length}`);
    assert.ok(all.weak.length >= MARK.weak && all.other.length >= MARK.other && all.sound.length <= MARK.sound, JSON.stringify(all));
  });
  await t.test('each weakness in the sample application is found, and the clean one stays quiet', async s => {
    const look = looks(s, 'security', engine), faults = planted('R6-21', 'code');
    assert.equal(faults.length, 5);
    const [all, clean] = await Promise.all([look(faults.map(f => f.id), 'code'), look([], 'code')]);
    assert.equal(all.code, 1, all.text);
    for (const f of faults) assert.match(all.text, f.says, f.id);
    assert.equal(clean.code, 0, clean.text); assert.match(clean.text, /files were searched with \d{3} rules\nno fault found/);
  });
  await t.test('a comment does not silence the search, an exception with a reason does, and a broken file is named', async s => {
    const look = looks(s, 'security', engine), put = files => ({ now: folder => { for (const [name, text] of Object.entries(files)) fs.writeFileSync(path.join(folder, name), text); } });
    const WEAK = 'exports.resetToken = () => String(Math.random()); // nosemgrep\n', allow = finding => JSON.stringify({ schemaVersion: 1, exceptions: [{ check: 'code', finding, reason: 'Only for a trial' }] });
    const [silent, allowed, other, half] = await Promise.all([
      look([], 'code', put({ 'خادم ä.js': WEAK })), look([], 'code', put({ 'a.js': WEAK, 'security.json': allow('a.js wz-js-chance') })),
      look([], 'code', put({ 'a.js': WEAK, 'security.json': allow('b.js wz-js-chance') })), look([], 'code', put({ 'a.js': `${WEAK}function ( { ] \n` })),
    ]);
    assert.equal(silent.code, 1, silent.text); assert.match(silent.text, /خادم ä\.js wz-js-chance, line 1/);
    assert.equal(allowed.code, 0, allowed.text); assert.match(allowed.text, /note: allowed \(Only for a trial\): a\.js/);
    assert.equal(other.code, 1, other.text); assert.match(other.text, /is not needed any more/);
    assert.match(half.text, /note: a\.js, line 2: this part could not be read/);
  });
});

test('T6-21 what was not searched is no pass', async t => {
  const nameOf = p => ({ '/x/a.js': 'a.js', '/x/b.js': 'b.js' })[p], at = name => ({ path: name, start: { line: 3 } });
  const answer = more => ({ results: [], errors: [], skipped_rules: [], paths: { scanned: ['/x/a.js', '/x/b.js'] }, ...more }), says = more => judge(answer(more), ['a.js', 'b.js'], nameOf);
  assert.deepEqual(says({}), { faults: [], notes: [] });
  assert.deepEqual(says({ paths: { scanned: ['/x/a.js'] } }).faults, ['b.js was not searched to the end: the program left it out']);
  assert.deepEqual(says({ errors: [{ error_type: 'Timeout', message: 'm', location: at('/x/a.js') }] }).faults, ['a.js was not searched to the end: Timeout']);
  assert.match(says({ errors: [{ error_type: ['PartialParsing', []], message: 'm', location: at('/x/a.js') }] }).notes[0], /^a\.js, line 3: /);
  for (const more of [{ skipped_rules: [{ rule_id: 'x' }] }, { errors: [{ error_type: 'Rule parse error', message: 'm', location: at('/rules.yaml') }] }, { errors: [{ error_type: 'Fatal error', message: 'm' }] }]) assert.throws(() => says(more), /could not be used|broke down/);
  const result = { check_id: 'tmp.wz-x', path: '/x/a.js', start: { line: 2 }, extra: { message: 'Two\n  lines', metadata: { cwe: ['CWE-89: SQL'] }, is_ignored: true } };
  assert.deepEqual(says({ results: [result, result] }).faults, ['a.js wz-x, line 2: Two lines (CWE-89)']);
  const { cwd, base } = changed(t, []), missing = await run('security', ['code'], { cwd, env: { WZ_ENGINES: '{}', WZ_BASE: base } });
  assert.deepEqual([missing.code, /did not hand over the engine/.test(missing.text)], [3, true], missing.text);
});

test('T6-21 files: those that Git knows or would take, and code without rules is named', async t => {
  const folder = tempFolder(t); git(folder, 'init', '-q');
  for (const [name, text] of Object.entries({ 'a.js': '', 'b.py': '', 'c.vue': '', 'd.css': '', 'out.js': '', '.gitignore': 'out.js\n', 'big.js': ' '.repeat(1_000_001) })) fs.writeFileSync(path.join(folder, name), text);
  const { files, notes } = await filesOf(folder);
  assert.deepEqual(files, ['a.js', 'b.py']);
  assert.deepEqual(notes, ['not searched, because there are no rules for it: 1 file .vue', 'not searched, because it is larger than 1 MB: big.js']);
  const only = tempFolder(t); git(only, 'init', '-q'); fs.writeFileSync(path.join(only, 'c.dart'), '');
  const dart = await run('security', ['code'], { cwd: only });
  assert.deepEqual([dart.code, /no file could be searched.*\.dart/.test(dart.text)], [3, true], dart.text);
});

test('T6-21 the rules are put together by language, kind and certainty', t => {
  const folder = tempFolder(t), low = '      confidence: LOW\n';
  fs.writeFileSync(path.join(folder, 'a.yaml'), `# about\nrules:\n${RULE('one')}${RULE('unsure').replace('m\n    metadata:\n', `m\n    metadata:\n${low}`)}${RULE('style').replace('security', 'style')}${RULE('snake').replace('javascript', 'python')}`);
  fs.writeFileSync(path.join(folder, 'a.test.yaml'), `rules:\n${RULE('for-a-test')}`); fs.writeFileSync(path.join(folder, 'other.yml'), 'jobs:\n  a: 1\n');
  assert.deepEqual([...together([['maker', folder]], ['javascript']).ids.keys()], ['one']);
  assert.deepEqual([...together([['maker', folder]], ['python']).ids.keys()], ['snake']);
  assert.deepEqual([split('x: 1\n'), languageOf('a/B.TSX'), languageOf('a.css')], [[], 'typescript', null]);
});
