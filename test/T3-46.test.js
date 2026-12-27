'use strict';
// R3-46: an existing plan is taken over, never replaced by a second one. It is read where it lies, keeps its IDs, and what is missing is named and
// proposed on a branch. Wizzed's own plan is compared with its own tools where that plan lies; the faults themselves are planted in T3-42.
const test = require('node:test'), assert = require('assert');
const fs = require('fs'), path = require('path');
const { stateProject } = require('./state-project.js');
const { build, SCOPE, SPEC } = require('./plan-project.js');

const named = p => { p.git('config', 'user.name', 'test'); p.git('config', 'user.email', 'test@example.invalid'); };

test('T3-46 a plan in the form of Wizzed is taken over where it lies, with its IDs, on a branch', async t => {
  const p = await stateProject(t), { files } = await build(), moved = Object.fromEntries(Object.entries(files).filter(([f]) => /scope|specification/.test(f)).map(([f, s]) => [f.replace(SCOPE, 'Plan/Scope').replace(SPEC, 'Plan/Spec'), s]));
  // Not sorted, one part missing, and no index.
  const one = 'Plan/Spec/phase-01-sample.md', rows = moved[one].split('\n').filter(l => /^\| WP/.test(l));
  moved[one] = moved[one].replace(rows.join('\n'), [...rows].reverse().join('\n')).replace(/## 7\. Risks\n.*\n/, '');
  named(p);
  const head = p.commit(moved), adopt = await p.wz(null, 'plan', '--adopt', 'Plan');
  p.ok(adopt);
  assert.deepEqual([adopt.data.places, adopt.data.branch, adopt.data.files.sort()], [{ scope: 'Plan/Scope', specification: 'Plan/Spec', index: 'Plan/requirements-index.md' }, 'wz/plan-adopt', [one, 'Plan/requirements-index.md', 'wizzed.json'].sort()]);
  assert.deepEqual([p.git('status', '--porcelain'), p.git('rev-parse', 'HEAD'), p.git('rev-parse', 'wz/plan-adopt~1')], ['', head, head], 'nothing changed here');
  assert.deepEqual(adopt.data.requirements, ['R1-01', 'R1-02', 'R1-03', 'R2-01', 'R2-02']);
  p.git('checkout', '-q', 'wz/plan-adopt');
  const r = await p.wz(null, 'plan', '--check');
  assert.deepEqual([r.exitCode, r.errors], [0, []], 'the branch holds a plan that passes');
  const text = fs.readFileSync(path.join(p.cwd, one), 'utf8');
  assert.deepEqual(text.split('\n').filter(l => /^\| WP/.test(l)).map(l => l.slice(2, 8)), ['WP1.01', 'WP1.03', 'WP1.02'], 'sorted by step, IDs as they were');
  assert.match(text, /## Risks\nOpen: /);
  p.git('checkout', '-q', 'main');
  assert.deepEqual([(await p.wz(null, 'plan', '--adopt', 'Plan')).errors[0].code], ['BRANCH_EXISTS']);
});

test('T3-46 a plan in another form: IDs in headings and lists', async t => {
  const p = await stateProject(t), text = '# Shop\n\n## Goals\nSell things.\n\n### FR-7 Buying\nA person buys.\n\n- **FR-12**: A bill | receipt is sent\n- [ ] NFR-1 - It is quick\n- See FR-7 again\n';
  p.commit({ 'notes/prd.md': text });
  p.git('config', 'user.useConfigOnly', 'true');
  const nameless = await p.wz(null, 'plan', '--adopt', 'notes/prd.md');
  assert.deepEqual([nameless.exitCode, nameless.errors[0].code], [4, 'NO_GIT_IDENTITY']);
  named(p);
  const r = p.ok(await p.wz(null, 'plan', '--adopt', 'notes/prd.md'));
  assert.deepEqual(r.data.requirements, ['FR-7', 'FR-12', 'NFR-1']);
  const now = p.git('show', 'wz/plan-adopt:notes/prd.md');
  assert.ok(now.startsWith(text.trimEnd()), 'its own words stay');
  assert.match(now, /^\| FR-12 \|  \| A bill \\\| receipt is sent \|  \|  \|$/m);
  for (const missing of ['FR-7 names no scope item', 'FR-12 has no work package', 'NFR-1 has no test']) assert.ok(r.data.missing.some(m => m.endsWith(missing)), missing);
  assert.deepEqual(JSON.parse(p.git('show', 'wz/plan-adopt:wizzed.json')).productPlan, { scope: 'notes/prd.md', specification: 'notes/prd.md', index: 'notes/requirements-index.md' });
});

test('T3-46 code without a plan gets none, and a place that is not there is said', async t => {
  const p = await stateProject(t);
  p.commit({ 'src/a.js': '1\n', 'src/README.md': '# Code\nIt does A.\n' });
  for (const [place, code] of [['src', 'NO_PLAN_FOUND'], ['plan', 'NOT_FOUND'], ['../x', 'WRONG_USE']]) { const r = await p.wz(null, 'plan', '--adopt', place); assert.deepEqual([r.exitCode, r.errors[0].code], [2, code], place); }
  assert.match((await p.wz(null, 'plan', '--adopt', 'src')).errors[0].hint, /only for what will be built/);
  assert.equal(p.git('branch', '--list', 'wz/plan-adopt'), '');
});
