'use strict';
// R2-02: results are passed, failed or not_run, and not_run always has a reason of section 5.6.
const test = require('node:test'), assert = require('assert');
const fs = require('fs'), net = require('net'), path = require('path');
const { windows, tempFolder, startWz, environment, git, cli } = require('./helpers.js');
const { makeProject } = require('./sample-project.js');
const { runChecks, outcome } = require('../core/check.js');
const { load } = require('../core/schema-check.js');

const node = (js, more) => ({ id: 'x', purpose: 'behaves', run: [process.execPath, '-e', js], cwd: '.', when: ['**'], needs: [], stage: 'fast', timeoutSeconds: 60, ...more });
const reasons = new RegExp(load('evidence').properties.reason.pattern);
const project = (t, checks, needs = {}) => {
  const cwd = makeProject(tempFolder(t), p => { p.checks = checks; p.needs = needs; p.facts.regulated = 'no'; delete p.impact; delete p.documents; delete p.entryPoints; });
  fs.writeFileSync(path.join(cwd, 'new.txt'), 'new');
  return { cwd, home: tempFolder(t) };
};
const reach = port => ({ probe: [process.execPath, '-e', `require('net').connect(${port}, '127.0.0.1', () => { console.log('there'); process.exit(); })`], match: '^there$', absent: 'network_absent' });

test('T2-02 each way a check can end', async t => {
  const server = net.createServer(s => s.on('error', () => {})).listen(0, '127.0.0.1');
  await new Promise(r => server.on('listening', r));
  const closed = net.createServer().listen(0, '127.0.0.1');
  await new Promise(r => closed.on('listening', r));
  const free = closed.address().port; await new Promise(r => closed.close(r));
  t.after(() => server.close());

  const { cwd, home } = project(t, [
    node('console.log("secret text")', { id: 'good' }),
    node('console.log("why it failed"); process.exit(3)', { id: 'bad' }),
    node('setInterval(() => {}, 1000)', { id: 'slow', timeoutSeconds: 1 }),
    node('', { id: 'no-tool', needs: ['tool'] }),
    node('', { id: 'no-program', run: ['no-such-program'] }),
    node('', { id: 'online', needs: ['network'] }),
    node('', { id: 'offline', needs: ['network', 'gone'] }),
    node('', { id: 'no-folder', cwd: 'gone' }),
    node('', { id: 'at-the-end', stage: 'full' }),
    node('', { id: 'other', when: ['elsewhere/**'] }),
  ], { tool: { probe: ['no-such-tool'], match: '' }, network: reach(server.address().port), gone: reach(free) });
  const r = await startWz(['check', '--json'], { cwd, home }), value = JSON.parse(r.stdout), { results, later, changed } = value.data;
  assert.deepEqual(Object.fromEntries(results.map(x => [x.check, [x.result, x.reason, x.exitCode]])), {
    good: ['passed', null, 0], bad: ['failed', null, 3], slow: ['failed', 'timeout', null],
    'no-tool': ['not_run', 'missing_need: tool', null], 'no-program': ['not_run', 'missing_need: no-such-program', null],
    online: ['passed', null, 0], offline: ['not_run', 'network_absent', null], 'no-folder': ['failed', null, null],
  });
  assert.deepEqual([later, changed], [['at-the-end'], ['new.txt']]);
  assert.equal(r.exitCode, 1);
  assert.equal(git(cwd, 'status', '--porcelain'), '?? new.txt', 'wz itself leaves nothing in the project');
  assert.equal(value.errors.length, 6, 'each one that did not pass is named');
  for (const x of results) if (x.reason) assert.match(x.reason, reasons);
  assert.equal(fs.readFileSync(results[1].log, 'utf8'), 'why it failed\n');
  assert.doesNotMatch(r.stdout, /secret text|why it failed/, 'the answer names the log and does not repeat it');
});

test('T2-02 a check that did not run is never "done"', () => {
  const code = (...results) => outcome(results.map(result => ({ check: 'x', result, message: 'm', reason: null, log: null }))).exitCode;
  assert.deepEqual([code('passed', 'passed'), code('passed', 'not_run'), code('not_run', 'failed'), code('failed'), code()], [0, 4, 1, 1, 0]);
});

test('T2-02 changed files without any check are named', async t => {
  const { cwd, home } = project(t, [node('', { when: ['elsewhere/**'] })]);
  const r = await startWz(['check', '--json'], { cwd, home }), value = JSON.parse(r.stdout);
  assert.deepEqual([r.exitCode, value.warnings.map(w => w.code), value.data.results], [0, ['NO_CHECK'], []]);
});

const until = async what => { for (let i = 0; i < 1000 && !what(); i++) await new Promise(r => setTimeout(r, 20)); assert.ok(what()); };
const waiting = file => [node(`require('fs').writeFileSync(${JSON.stringify(file.replaceAll('\\', '/'))}, ''); setInterval(() => {}, 1000)`, { id: 'one' }), node('', { id: 'two' })];
const stopped = [['one', 'not_run', 'stopped_by_person'], ['two', 'not_run', 'stopped_by_person']];
const short = results => results.map(x => [x.check, x.result, x.reason]);

test('T2-02 stopped by a person: this check and all that follow did not run', async t => {
  const root = tempFolder(t), begun = path.join(root, 'begun'), stop = new AbortController();
  const all = runChecks({ needs: {} }, waiting(begun), { root, logs: path.join(root, 'logs'), signal: stop.signal });
  await until(() => fs.existsSync(begun)); stop.abort();
  assert.deepEqual(short((await all).results), stopped);
});

test('T2-02 the same with the signal of the keyboard', { skip: windows && 'Windows cannot send this signal to another program' }, async t => {
  const begun = path.join(tempFolder(t), 'begun'), { cwd, home } = project(t, waiting(begun));
  const child = require('child_process').spawn(process.execPath, [cli, 'check', '--json'], { cwd, env: environment(home) });
  let text = ''; child.stdout.on('data', d => { text += d; });
  const end = new Promise(r => child.on('close', r));
  await until(() => fs.existsSync(begun)); child.kill('SIGINT');
  assert.equal(await end, 4);
  assert.deepEqual(short(JSON.parse(text).data.results), stopped);
});
