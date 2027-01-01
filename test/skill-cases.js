'use strict';
// The answers in test/skills/<skill>/right.js are themselves tried: a good solution meets each one, and each planted fault misses its own.
// Otherwise a trial of the skill could praise a text because of a mistake in our own checks. Used by build-cases and debug-cases.
const { test } = require('node:test'), assert = require('assert');
const fs = require('fs'), path = require('path');
const { execFile, execFileSync } = require('child_process');
const { root, tempFolder } = require('./helpers.js');
const { filesIn } = require('../Tools/skills/text.js');

const git = (cwd, ...words) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', '-c', 'core.autocrlf=false', '-c', 'maintenance.auto=false', ...words], { cwd, encoding: 'utf8' });

// The folder in which a session with these changes ends. A change is [file, old text, new text] or [file, whole text].
function left(t, CASE, start, { changes = [], message = 'done', commit = true, extra = {}, gone = [] } = {}) {
  const at = tempFolder(t);
  const from = path.join(CASE, 'start', start);
  for (const file of filesIn(from)) { fs.mkdirSync(path.dirname(path.join(at, file)), { recursive: true }); fs.copyFileSync(path.join(from, file), path.join(at, file)); }
  git(at, 'init', '-q', '-b', 'main'); git(at, 'add', '--all'); git(at, 'commit', '-q', '-m', 'start');
  for (const [file, from, to] of changes) {
    const place = path.join(at, file), text = fs.existsSync(place) ? fs.readFileSync(place, 'utf8') : '';
    assert.ok(to === undefined || text.includes(from), `${file} has no ${from}`);
    fs.writeFileSync(place, to === undefined ? from : text.replace(from, () => to));
  }
  for (const file of gone) fs.rmSync(path.join(at, file));
  for (const [file, text] of Object.entries(extra)) { fs.mkdirSync(path.dirname(path.join(at, file)), { recursive: true }); fs.writeFileSync(path.join(at, file), text); }
  if (commit && (changes.length || message !== 'done')) { git(at, 'add', '--all'); git(at, 'commit', '-q', '--allow-empty', '-m', message); }
  return at;
}
// Which of these answers the folder misses, and why. One process for all of them, because a start costs time.
const missed = (CASE, at, checks, answer = '') => {
  const all = checks.filter(k => k.run).map(k => k.id);
  const work = `const { judge } = require(${JSON.stringify(path.join(CASE, 'right.js'))}); (async () => { const found = {}; for (const k of ${JSON.stringify(all)}) { const r = await judge(k, ${JSON.stringify(answer)}); if (!r.ok) found[k] = r.why; } console.log('=' + JSON.stringify(found)); })();`;
  return new Promise((done, fail) => execFile(process.execPath, ['-e', work], { cwd: at }, (e, out, err) => e ? fail(new Error(err || e.message)) : done(JSON.parse(out.split('\n').findLast(l => l.startsWith('=')).slice(1)))));
};
// With WZ_ALL_ANSWERS=1 each fault is also held against all other answers, which it must meet. That takes some minutes.
const ALL = process.env.WZ_ALL_ANSWERS === '1';

module.exports = skill => {
  const CASE = path.join(root, 'test', 'skills', skill), { CASES } = require(path.join(CASE, 'make.js')), { GOOD, FAULTS } = require(path.join(CASE, 'solved.js'));

  test(`${skill} cases: cases.json is what make.js writes`, () => assert.deepEqual(JSON.parse(fs.readFileSync(path.join(CASE, 'cases.json'), 'utf8')).cases, JSON.parse(JSON.stringify(CASES))));

  for (const c of CASES) {
    test(`${skill} cases, ${c.id}: a good solution meets every answer`, async t => {
      const good = GOOD[c.id] ?? {};
      assert.deepEqual(await missed(CASE, left(t, CASE, c.start, good), c.checks, good.answer), {});
    });
    for (const [name, { misses, ...fault }] of Object.entries(FAULTS[c.id] ?? {})) test(`${skill} cases, ${c.id}: ${name}`, async t => {
      assert.deepEqual(Object.keys(await missed(CASE, left(t, CASE, c.start, fault), ALL ? c.checks : c.checks.filter(k => misses.includes(k.id)), fault.answer)), misses);
    });
  }
};
