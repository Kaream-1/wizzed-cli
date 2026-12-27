'use strict';
// E1-02: the holder of a package is a local claim. A second local session is refused.
const test = require('node:test'), assert = require('assert');
const fs = require('fs'), path = require('path');
const { spawnSync } = require('child_process');
const { tempFolder, environment, wz, startWz, git } = require('./helpers.js');
const { makeProject } = require('./sample-project.js');
const { check, load } = require('../core/schema-check.js');

const session = name => ({ WZ_SESSION: name, WZ_AGENT: 'any' });
const json = r => JSON.parse(r.stdout);

function start(t) {
  const home = tempFolder(t), cwd = makeProject(tempFolder(t));
  const claims = path.join(home, '.wizzed', 'state', 'claims', 'example-tool');
  return { home, cwd, claims, run: (name, ...words) => wz(['claim', ...words, '--json'], { cwd, home, env: name ? session(name) : {} }) };
}

test('TE1-02 a claim is stored in its final format, and a second session is refused', t => {
  const { run, claims, cwd, home } = start(t);
  const first = run('one', 'p-012');
  assert.equal(first.exitCode, 0, first.stdout);
  const stored = JSON.parse(fs.readFileSync(path.join(claims, 'p-012.json'), 'utf8'));
  assert.deepEqual(json(first).data.claim, stored);
  assert.deepEqual(check(load('claim'), stored), []);
  assert.deepEqual([stored.project, stored.package, stored.session, stored.agent, stored.branch, stored.renewal, stored.takenOverFrom],
    ['example-tool', 'p-012', 'one', 'any', 'wz/täst', 0, null]);

  const second = run('two', 'p-012');
  assert.equal(second.exitCode, 3);
  assert.equal(json(second).errors[0].code, 'HELD');
  assert.equal(json(second).data.claim.claimId, stored.claimId);
  assert.equal(run('two', 'p-013').exitCode, 0, 'another package is free');
  assert.deepEqual(fs.readdirSync(claims).sort(), ['p-012.json', 'p-013.json'], 'no temporary file stays');

  const status = spawnSync('git', ['status', '--porcelain', '--ignored'], { cwd, env: environment(home), encoding: 'utf8' });
  assert.equal(status.stdout, '', 'the project is not changed');
});

test('TE1-02 of twelve sessions at the same moment exactly one wins', async t => {
  const { cwd, home, claims } = start(t);
  const all = await Promise.all(Array.from({ length: 12 }, (_, i) => startWz(['claim', 'p-1', '--json'], { cwd, home, env: session(`s${i}`) })));
  const won = all.filter(r => r.exitCode === 0);
  assert.equal(won.length, 1);
  assert.ok(all.every(r => r.exitCode === 0 || (r.exitCode === 3 && json(r).errors[0].code === 'HELD')));
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(claims, 'p-1.json'), 'utf8')), json(won[0]).data.claim);
  assert.deepEqual(fs.readdirSync(claims), ['p-1.json']);
});

test('TE1-02 only the holder releases, and the next claim is a new one', t => {
  const { run } = start(t);
  const first = json(run('one', 'p-1')).data.claim;
  assert.equal(json(run('two', 'p-1', '--status')).data.claim.claimId, first.claimId);
  const refused = run('two', 'p-1', '--release');
  assert.equal(refused.exitCode, 3); assert.equal(json(refused).errors[0].code, 'HELD');
  assert.equal(run('one', 'p-1', '--release').exitCode, 0);
  assert.equal(json(run('one', 'p-1', '--status')).data.claim, null);
  assert.equal(json(run('one', 'p-1', '--release')).errors[0].code, 'NOT_HELD');
  assert.notEqual(json(run('two', 'p-1')).data.claim.claimId, first.claimId);
});

test('TE1-02 sessions without a name also exclude each other, and wz says what it cannot tell', t => {
  const { run } = start(t);
  const first = json(run(null, 'p-1'));
  assert.equal(first.data.claim.session, 'unknown');
  assert.equal(first.warnings[0].code, 'UNNAMED_SESSION');
  assert.equal(run(null, 'p-1').exitCode, 3);
  assert.equal(run('two', 'p-1', '--release').exitCode, 3);
  assert.equal(json(run(' ', 'p-2')).data.claim.session, 'unknown', 'a blank name is no name');
  assert.equal(run(' ', 'p-2', '--status').exitCode, 0);
});

test('TE1-02 a damaged claim is an error, never a free package', t => {
  const { run, claims } = start(t);
  run('one', 'p-1');
  for (const text of ['', '{"schemaVersion":1', '{"schemaVersion":1}']) {
    fs.writeFileSync(path.join(claims, 'p-1.json'), text);
    for (const words of [['p-1'], ['p-1', '--status'], ['p-1', '--release']]) assert.equal(run('two', ...words).exitCode, 2, words.join(' '));
  }
});

test('TE1-02 wrong use', t => {
  const { run, home, cwd } = start(t);
  for (const words of [['../x'], ['milestone'], ['P-1'], [], ['p-1', 'p-2'], ['p-1', '--status', '--release']]) assert.equal(run('one', ...words).exitCode, 2, words.join(' '));
  assert.equal(fs.existsSync(path.join(home, '.wizzed')), false);
  const outside = r => json(r).errors[0].code;
  assert.equal(outside(wz(['claim', 'p-1', '--json'], { cwd: tempFolder(t), home })), 'NO_REPOSITORY');
  git(cwd, 'checkout', '-q', '--detach');
  assert.equal(outside(run('one', 'p-1')), 'NO_BRANCH');
  git(cwd, 'checkout', '-q', 'main'); git(cwd, 'rm', '-q', 'wizzed.json'); git(cwd, 'commit', '-qm', 'no profile');
  assert.equal(outside(run('one', 'p-1')), 'NO_PROFILE');
});

test('TE1-02 the name of the device comes from its settings', t => {
  const { run, home } = start(t);
  fs.mkdirSync(path.join(home, '.wizzed'));
  const settings = path.join(home, '.wizzed', 'config.json');
  fs.writeFileSync(settings, JSON.stringify({ schemaVersion: 1, device: 'desk', projects: [] }));
  assert.equal(json(run('one', 'p-1')).data.claim.device, 'desk');
  fs.writeFileSync(settings, JSON.stringify({ schemaVersion: 1, device: 'desk', projects: [], token: 'x' }));
  const r = run('one', 'p-2');
  assert.equal(r.exitCode, 2); assert.match(json(r).errors[0].message, /config\.json: token: unknown field/);
});
