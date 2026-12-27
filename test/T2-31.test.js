'use strict';
// R2-31: wz doctor reports an agent in the CI that a text from outside can reach together with write access or secrets.
const { test } = require('node:test'), assert = require('assert');
const fs = require('fs'), path = require('path');
const { look } = require('../core/ci-agents.js');
const { real } = require('./real-engines.js');

const sample = name => fs.readFileSync(path.join(__dirname, 'workflows', name), 'utf8'), W = '.github/workflows/';
const ask = files => look(new Map(Object.entries(files).map(([name, text]) => [name.includes('/') || name.startsWith('.') ? name : W + name, text])));
const AGENT = '      - run: codex exec "look"\n', job = (more = '', top = 'permissions: {}\n') => `${top}jobs:\n  a:\n    runs-on: x\n${more}    steps:\n${AGENT}`;

test('T2-31 of the three sample workflows the two unsafe ones are reported, with the reason', () => {
  const { reports, agents, unread } = ask({ 'safe.yml': sample('safe.yml'), 'unsafe-write.yml': sample('unsafe-write.yml'), 'unsafe-secret.yml': sample('unsafe-secret.yml') });
  assert.deepEqual([agents.length, unread], [3, []]);
  assert.deepEqual(reports.map(r => [path.basename(r.file), r.triggers, r.access]), [
    ['unsafe-secret.yml', ['pull_request_target'], ['the secret MODEL_KEY', 'the secret DEPLOY_KEY']],
    ['unsafe-write.yml', ['issues'], ['write access', 'the secret MODEL_KEY']]]);
});

test('T2-31 every way to write a trigger and an access is understood', () => {
  const triggers = ['on: issues', 'on: [push, issues]', 'on: {issues: {types: [opened]}}', '"on":\n  issues:\n    types: [opened]', 'on:\n- push\n- issues', 'on:\n  - issues # new', 'on: [push,\n  issues]'];
  for (const on of triggers) assert.equal(ask({ 'a.yml': `${on}\n${job('    permissions: {contents: write}\n')}` }).reports.length, 1, on);
  const given = { 'permissions: write-all\n': /write access/, 'permissions:\n  contents: "write"\n': /write access/, '': /usual permissions/, 'permissions: {}\nenv: {A: "${{ secrets[\'KEY\'] }}"}\n': /secret KEY/, 'permissions: {}\nenv: {A: "${{ toJSON(secrets) }}"}\n': /all secrets/ };
  for (const [top, wanted] of Object.entries(given)) assert.match(ask({ 'a.yml': `on: issues\n${job('', top)}` }).reports[0]?.access.join() ?? 'nothing', wanted, top);
  // One job that states its permissions does not speak for the other.
  assert.match(ask({ 'a.yml': `on: issues\n${job('    permissions: {}\n', '')}  b:\n    steps: []\n` }).reports[0].access.join(), /usual permissions/);
});

test('T2-31 what cannot be reached, or gives nothing, stays quiet', () => {
  const quiet = {
    'pull request without rights': `on: pull_request\n${job('', 'permissions: write-all\n')}`, 'by hand': `on: workflow_dispatch\n${job('', '')}`, 'reading only': `on: issues\n${job()}`,
    'a branch of that name': `on:\n  push:\n    branches: [issues]\n${job('', '')}`, 'no agent': `on: issues\npermissions: write-all\njobs:\n  a:\n    steps:\n      - run: echo codex\n`,
    'only a comment': `on: issues\njobs:\n  a:\n    steps:\n      # - run: codex exec "look"\n      - run: echo\n`, 'its own token': `on: issues\n${job('    env: {T: "${{ secrets.GITHUB_TOKEN }}"}\n')}` };
  for (const [name, text] of Object.entries(quiet)) assert.deepEqual(ask({ 'a.yml': text }).reports, [], name);
});

test('T2-31 an agent behind a called workflow or action is found, and another platform is named as not read', () => {
  const called = ask({ 'a.yml': 'on: issue_comment\npermissions: {}\njobs:\n  a:\n    uses: ./.github/workflows/b.yml\n    secrets: inherit\n', 'b.yml': 'on: workflow_call\npermissions: {}\njobs:\n  b:\n    steps:\n      - uses: ./tools/fix\n', 'tools/fix/action.yml': `runs:\n  steps:\n${AGENT}` });
  assert.deepEqual(called.reports.map(r => [r.file, r.place, r.access]), [[`${W}a.yml`, 'tools/fix/action.yml:3', ['all secrets']]]);
  assert.deepEqual(ask({ '.gitlab-ci.yml': 'job:\n  script:\n    - claude -p "look"\n', 'c.yml': `${job()}` }).unread, [`${W}c.yml`, '.gitlab-ci.yml'].sort());
});

test('T2-31 wz doctor names the unsafe workflows of a project, and says when the engine did not look', async t => {
  const { claimed, node } = require('./claimed-project.js'), p = await claimed(t, [node('unit', '')], { claim: false, before: ['-r', path.join(__dirname, 'fake-engines.js')] });
  p.write({ [`${W}safe.yml`]: sample('safe.yml') });
  const quiet = await p.wz(['doctor']);
  assert.deepEqual([quiet.data.agentsInCi, p.codes(quiet).filter(c => c === 'AGENT_IN_CI')], [[`${W}safe.yml`], []]);
  assert.ok(quiet.warnings.some(w => w.code === 'CI_NOT_READ' && /not looked through/.test(w.message)), JSON.stringify(quiet.warnings));
  p.write({ [`${W}unsafe-write.yml`]: sample('unsafe-write.yml') });
  const r = await p.wz(['doctor']), found = r.errors.filter(e => e.code === 'AGENT_IN_CI');
  assert.deepEqual([r.exitCode, found.length], [1, 1]);
  assert.match(found[0].message, /unsafe-write\.yml: .*through issues, and it has write access, the secret MODEL_KEY/);
});

test('T2-31 the real engine finds every planted weakness through wz doctor, and none in sound workflows', { skip: real.skip }, async t => {
  const { claimed, node } = require('./claimed-project.js'), p = await claimed(t, [node('unit', '')], { claim: false, before: ['-r', path.join(__dirname, 'fake-engines.js')] });
  const { planted, flows } = require('../engines/cases/workflows.js');
  real.install(p.home, 'workflows');
  // The engine is asked only about workflows with an agent, so each gets one.
  for (const [name, text] of Object.entries(flows)) p.write({ [`${W}${name}.yml`]: `${text}      - run: codex exec "look"\n` });
  p.write({ [`${W}safe.yml`]: sample('safe.yml') });
  const r = await p.wz(['doctor']), all = [...r.errors, ...r.warnings].filter(e => e.code === 'CI_WEAKNESS').map(e => e.message);
  assert.deepEqual(planted.filter(n => !all.some(m => m.startsWith(`${W}${n}.yml:`) && m.endsWith(`(${n})`))), [], all.join('\n'));
  assert.deepEqual(all.filter(m => /(plain|by-hand|safe)\.yml/.test(m)), []);
});
