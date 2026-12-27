'use strict';
// R1-02: every command supports --json with the envelope of section 4.1 and the exit codes of section 4.2.
const test = require('node:test'), assert = require('assert');
const fs = require('fs'), path = require('path');
const { root, tempFolder, wz, cases } = require('./helpers.js');
const { EXIT, WzError, envelope, failure } = require('../core/envelope.js');
const { commands } = require('../core/cli.js');
const { check, load } = require('../core/schema-check.js');

function checkEnvelope(value, exitCode) {
  assert.deepEqual(check(load('envelope'), value), []);
  assert.equal(value.exitCode, exitCode);
  assert.equal(value.ok, exitCode === 0);
  assert.equal(value.errors.length === 0, value.ok, 'a failure names a reason, a success has no error');
}

test('T1-02 each command has a success and a failure case', () => {
  assert.deepEqual(Object.keys(cases()).sort(), [...Object.keys(commands), 'guide', 'help', 'version'].sort());
});

for (const [name, both] of Object.entries(cases())) {
  for (const kind of ['success', 'failure']) {
    test(`T1-02 ${name}: ${kind}`, t => {
      const one = both[kind], home = tempFolder(t), cwd = tempFolder(t), exitCode = one.exitCode ?? 0;
      assert.equal(kind === 'success', exitCode === 0);
      const options = { cwd, home, ...one.prepare?.({ cwd, home, t }) };
      const r = wz([...one.words, '--json'], options);
      assert.equal(r.exitCode, exitCode, r.stdout + r.stderr);
      assert.equal(r.stderr, '');
      const value = JSON.parse(r.stdout);
      checkEnvelope(value, exitCode);
      assert.equal(value.command, name);
      if (one.code) assert.equal(value.errors[0].code, one.code);
    });

    test(`T1-02 ${name}: ${kind}, for people`, t => {
      const one = both[kind], home = tempFolder(t), cwd = tempFolder(t);
      const r = wz(one.words, { cwd, home, ...one.prepare?.({ cwd, home, t }) });
      assert.equal(r.exitCode, one.exitCode ?? 0);
      assert.ok((kind === 'success' ? r.stdout : r.stderr).trim());
      assert.throws(() => JSON.parse(r.stdout));
    });
  }
}

test('T1-02 wrong words end with exit 2, also when they are not a command', t => {
  const home = tempFolder(t);
  for (const [words, code] of [[['no-such-command'], 'UNKNOWN_COMMAND'], [['--no-such-option'], 'WRONG_USE'], [['constructor'], 'UNKNOWN_COMMAND'], [[''], 'UNKNOWN_COMMAND']]) {
    const r = wz([...words, '--json'], { cwd: home, home });
    assert.equal(r.exitCode, 2, words[0]);
    const value = JSON.parse(r.stdout);
    checkEnvelope(value, 2);
    assert.equal(value.errors[0].code, code);
  }
});

test('T1-02 the exit codes are those of the specification', () => {
  const text = fs.readFileSync(path.join(root, 'docs', 'reference', 'format-examples.md'), 'utf8');
  const table = text.match(/### 4\.2 Exit codes\n([\s\S]*?)\n### /)[1];
  assert.deepEqual([...table.matchAll(/^\| (\d) \|/gm)].map(m => +m[1]), Object.values(EXIT));
});

test('T1-02 a failure without a reason and an unknown exit code are refused', () => {
  assert.throws(() => envelope('x', { exitCode: 1 }));
  assert.throws(() => envelope('x', { exitCode: 7, errors: [{ code: 'A', message: 'b' }] }));
  assert.throws(() => envelope('x', { exitCode: 0, errors: [{ code: 'A', message: 'b' }] }));
});

test('T1-02 a fault inside wz is never read as "a check failed" or as done', () => {
  checkEnvelope(failure('x', new TypeError('planted')), EXIT.outside);
  checkEnvelope(failure('x', new WzError(EXIT.refused, 'HELD', 'planted')), EXIT.refused);
});
