'use strict';
// R4-12: a time limit ends a session with its whole process tree, and keeps the work as a commit on the branch.
const { test } = require('node:test'), assert = require('assert');
const fs = require('fs'), path = require('path');
const { runProject } = require('./run-project.js');
const { codes, counted, failures } = require('./failures.js');
const watching = require('../core/watch.js');
const { isRunning } = require('../core/running.js');
const { session: { mostMinutes, silentMinutes } } = require('../schema/defaults.json');

const USUAL = { ...watching.LIMITS };
test.afterEach(() => { Object.assign(watching.LIMITS, USUAL); });
// The program that the session left behind. Not by its number alone: Windows soon gives that to another program, and a second session starts many.
const alive = p => { const file = path.join(p.agent.folder, 'child'); return isRunning(+fs.readFileSync(file, 'utf8'), fs.statSync(file).mtimeMs); };
const author = p => { p.git('config', 'user.name', 'owner'); p.git('config', 'user.email', 'owner@example.invalid'); }; // For the commit that wz makes.
const WAITS = { files: { 'p-1/half.txt': 'half\n', 'strange.txt': 'x' }, keep: true, child: true, stay: true };

test('T4-12 a session that waits forever is ended after its time, with its programs, and its work is a commit', async t => {
  assert.deepEqual([mostMinutes, silentMinutes, USUAL.session, USUAL.silent], [90, 10, 90 * 60_000, 10 * 60_000]);
  const p = await runProject(t, { work: [WAITS, { files: { 'strange.txt': null, 'p-1/a.txt': 'one\n' } }] });
  author(p); watching.LIMITS.session = 8000;
  const r = await p.run();
  assert.deepEqual([codes(r), counted(p), await failures(p)], [[6, ['SESSION_TOO_LONG']], [1, 0, 0], ['F2 session']], 'this stops the package');
  assert.equal(await alive(p), false, 'a program that the session left behind has ended, too');
  assert.equal(p.git('show', '--name-only', '--format=%s', r.data.branch), 'Work on p-1, as it was when its session was ended\n\np-1/half.txt', 'only what belongs to the package');
  assert.ok(fs.existsSync(path.join(r.data.worktree, 'strange.txt')), 'the rest stays where it was');
  watching.LIMITS.session = USUAL.session;
  const next = p.ok(await p.run()).data;
  assert.deepEqual([next.state, p.git('show', `${next.commit}:p-1/half.txt`)], ['finished', 'half']);
});

test('T4-12 a session that says nothing is ended, its work is a commit, and a new one goes on', async t => {
  const p = await runProject(t, { work: [{ ...WAITS, files: { 'p-1/half.txt': 'half\n' } }, { own: true }] });
  author(p); watching.LIMITS.silent = 5000;
  const running = p.run();
  const r = p.ok(await running);
  assert.deepEqual([r.data.state, counted(p), await failures(p), await alive(p)], ['finished', [2, 1, 0], ['F2 session'], false]);
  assert.equal(p.git('show', `${r.data.commit}:p-1/half.txt`), 'half');
  assert.match(p.asked.join('\n'), /no output for 5 seconds/);
});
