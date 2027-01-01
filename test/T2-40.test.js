'use strict';
// R2-40: `wz check --impact` lists the files and tests that use a file, for the present state of the worktree. The answer names what the
// engine cannot see, changes nothing else, and without an engine it is "not_run" and never an empty list.
const test = require('node:test'), assert = require('assert');
const fs = require('fs'), path = require('path');
const { filesIn, startWz, tempFolder } = require('./helpers.js');
const { node, SESSION } = require('./claimed-project.js');
const { FILES, KNOWN, own, impactProject, user } = require('./impact-project.js');
const { real } = require('./real-engines.js');
const wrapper = require('../adapters/impact/graphify.js');

const dataOf = home => path.join(home, '.wizzed', 'state', 'impact', 'example-tool');
function notRun(r, reason, says) {
  assert.equal(r.exitCode, 4, JSON.stringify(r.errors));
  assert.deepEqual([r.data.result, r.data.reason, r.data.users, r.errors[0].code], ['not_run', reason, null, 'IMPACT_NOT_RUN']);
  assert.match(r.errors[0].message, says);
}

test('T2-40 every known user is named, at every distance, and also after a change', async t => {
  const p = await impactProject(t, own()), all = Object.keys(KNOWN), r = await p.impact(...all);
  assert.equal(r.exitCode, 0, JSON.stringify(r.errors));
  for (const of of all) assert.deepEqual(p.usersOf(r, of), KNOWN[of], of);
  assert.deepEqual([r.data.engine, r.data.result, r.data.files, r.data.unread, r.data.notSeen], ['own', 'answered', all, ['**/*.xyz'], ['uses through a string']]);

  // Changed and new files that nobody committed, and a deleted one.
  p.write({ 'src/new.ts': "import { lonely } from './lonely';\n", 'src/roles.ts': 'export const role = 1;\n', 'src/useA.ts': null });
  const later = await p.impact(...all);
  assert.deepEqual(all.map(of => p.usersOf(later, of)), [[], [], [user('src/useB.ts', 1)], [user('src/new.ts', 1)]]);

  // For people, from a folder inside the project. "None seen" stands beside what was not looked at.
  const text = await startWz(['check', '--impact', 'lonely.ts', path.join(p.cwd, 'src', 'a', 'util.ts')], { cwd: path.join(p.cwd, 'src'), home: p.home, env: SESSION });
  assert.equal(text.exitCode, 0, text.stderr);
  for (const line of [/^src\/lonely\.ts is used by 1 file$/m, /^    src\/new\.ts  1 step$/m, /^src\/a\/util\.ts: no user seen$/m, /^Not read \(1\): \*\*\/\*\.xyz$/m, /^Not seen: uses through a string$/m, /no proof/]) assert.match(text.stdout, line);

  // Always both steps in this order, and no evidence.
  const [data] = fs.readdirSync(dataOf(p.home)).filter(n => !n.endsWith('.json'));
  assert.equal(fs.readFileSync(path.join(dataOf(p.home), data, 'steps'), 'utf8'), 'update\nask\n'.repeat(3));
  assert.deepEqual(p.allRecords(), []);
});

test('T2-40 what the engine cannot read is named, and a file of that kind has no answer', async t => {
  const p = await impactProject(t, own());
  const both = await p.impact('src/a/util.ts', 'notes.xyz');
  assert.equal(both.exitCode, 0);
  assert.deepEqual([p.usersOf(both, 'src/a/util.ts').length, both.warnings.map(w => w.code)], [1, ['IMPACT_UNKNOWN']]);
  notRun(await p.impact('notes.xyz'), 'missing_need: a reader for notes.xyz', /cannot read/);
  for (const words of [[], ['no-such.ts'], ['src'], ['../outside.ts'], ['SRC/db.ts'], ['src/db.ts', '--final']]) {
    const r = await p.impact(...words);
    assert.deepEqual([r.exitCode, r.errors[0].code], [2, 'WRONG_USE'], words.join());
  }
});

test('T2-40 without an engine, or if it is missing, fails or says something else, the answer is not_run', async t => {
  const p = await impactProject(t, own());
  for (const [mode, says] of [
    ['update fails', /ended with 7/], ['ask fails', /ended with 7/], ['says nothing useful', /did not print JSON/], ['says []', /users must be|unread must be/], ['says {"users":[]}', /unread/],
    ['says {"users":[{"file":"x","steps":1}],"unread":[],"notSeen":[]}', /"of"/], ['says {"users":[{"of":"src/db.ts","file":"x","steps":0}],"unread":[],"notSeen":[]}', /steps of x/],
  ]) {
    p.write({ mode });
    notRun(await p.impact('src/db.ts'), 'blocked_by_earlier_failure', says);
  }
  const data = fs.readdirSync(dataOf(p.home)).find(n => !n.endsWith('.json'));
  assert.ok(fs.readFileSync(path.join(dataOf(p.home), data, 'steps'), 'utf8').startsWith('update\nupdate\nask\n'), 'after a failed update nothing is asked');
});

test('T2-40 no engine, an absent need, an unknown program, a missing engine of Wizzed and one that is too slow', async t => {
  const absent = { needs: { tool: { probe: [process.execPath, '-e', 'process.exit(1)'], match: '.' } } };
  await Promise.all([
    [null, 'missing_need: impact', /names no engine/],
    [own({ needs: ['tool'] }), 'missing_need: tool', /tool/, absent],
    [own({ update: ['no-such-program'] }), 'missing_need: own', /no-such-program/],
  ].map(async ([impact, reason, says, more]) => notRun(await (await impactProject(t, impact, { change: x => Object.assign(x, more) })).impact('src/db.ts'), reason, says)));
  await Promise.all([
    [own({ update: ['wz:impact'], ask: ['wz:impact'] }), 'missing_need: impact', /wz-install/],
    [own({ timeoutSeconds: 1 }), 'timeout', /not finished after 1 seconds/, { mode: 'slow' }],
  ].map(async ([impact, reason, says, files]) => notRun(await (await impactProject(t, impact, { files })).impact('src/db.ts'), reason, says)));
});

test('T2-40 the answer changes nothing: the class, the checks and the final result are the same with a broken engine', async t => {
  const p = await impactProject(t, own({ update: ['no-such-program'] }), { claim: true, change: x => { x.checks = [node('unit', '')]; } });
  const before = await p.wz(['check']);
  notRun(await p.impact('src/db.ts'), 'missing_need: own', /no-such-program/);
  const after = await p.wz(['check']), end = await p.final();
  assert.deepEqual([after.data.class, after.data.results.map(r => r.check)], [before.data.class, before.data.results.map(r => r.check)]);
  assert.deepEqual([end.exitCode, end.data.ready], [0, true], JSON.stringify(end.errors));
  assert.ok(p.read().every(r => r.check === 'unit'));
});

test('T2-40 the data belongs to one worktree and goes with it', async t => {
  const p = await impactProject(t, own()), gone = path.join(dataOf(p.home), 'gone');
  fs.mkdirSync(gone, { recursive: true }); fs.writeFileSync(path.join(gone, 'x'), ''); fs.writeFileSync(`${gone}.json`, JSON.stringify({ root: path.join(tempFolder(t), 'no-longer') }));
  assert.equal((await p.impact('src/db.ts')).exitCode, 0);
  const left = fs.readdirSync(dataOf(p.home)), [note] = left.filter(n => n.endsWith('.json'));
  assert.equal(left.length, 2);
  assert.equal(path.resolve(JSON.parse(fs.readFileSync(path.join(dataOf(p.home), note), 'utf8')).root), path.resolve(p.cwd));
});

// What Graphify 0.9.132 printed for this project, and texts that could be read wrongly.
const HEAD = 'Affected nodes for db.ts\nRelations: calls, imports_from\nDepth: 100000\n';
test('T2-40 the wrapper reads the answer of the engine whole, or not at all', async () => {
  assert.deepEqual(wrapper.read(`${HEAD}- roles.ts [imports_from] src/roles.ts:L1\n- role() [calls] src/roles.ts:L2,L9\n- a [b] c [calls] src/[id] x.ts:L3\n- d [calls] e.ts\n`).files, ['src/roles.ts', 'src/roles.ts', 'src/[id] x.ts', 'e.ts']);
  assert.deepEqual(wrapper.read(`${HEAD}No affected nodes found.\n`).files, []);
  for (const text of ['', HEAD, `${HEAD}something new\n`, 'No affected nodes found.\n']) assert.throws(() => wrapper.read(text));

  const says = r => ({ run: async () => ({ exitCode: 0, stdout: '', stderr: '', ...r }) });
  await wrapper.update(says({}));
  await assert.rejects(wrapper.update(says({ exitCode: 1 })), /ended with 1/);
  await assert.rejects(wrapper.update(says({ stderr: '[graphify] WARNING: Refusing to overwrite' })));
});

test('T2-40 the wrapper fails if the engine does not answer for exactly this file, and names what it left out', async t => {
  const data = tempFolder(t), nodes = [['a', 'src/db.ts'], ['b', 'src/roles.ts'], ['c', 'src/page.ts'], ['d', 'src/far.ts']].map(([id, source_file]) => ({ id, source_file }));
  fs.writeFileSync(path.join(data, 'graph.json'), JSON.stringify({ nodes, links: [['b', 'a', 'calls'], ['c', 'b', 'calls'], ['d', 'a', 'contains']].map(([source, target, relation]) => ({ source, target, relation })) }));
  const ask = r => wrapper.ask({ data, files: ['src/db.ts', 'notes.xyz'], all: Object.keys(FILES).slice(0, 3).concat('notes.xyz'), run: async words => { assert.deepEqual(words.slice(0, 2), ['affected', 'src/db.ts']); return { exitCode: 0, stderr: '', ...r }; } });
  const list = `- x [calls] src/page.ts:L1\n- y [calls] src/roles.ts:L1\n- z [calls] src/far.ts:L1\n- own [calls] src/db.ts:L4\n`, answer = await ask({ stdout: HEAD + list });
  assert.deepEqual(answer.users.map(u => [u.file, u.steps, u.way]), [['src/page.ts', 2, ['src/roles.ts']], ['src/roles.ts', 1, []], ['src/far.ts', null, null]]);
  assert.deepEqual(answer.unread, ['notes.xyz']);
  assert.ok(answer.notSeen.some(n => /string/.test(n)));
  await assert.rejects(ask({ stdout: HEAD.replace('db.ts', 'other.ts') + list }), /instead of src\/db\.ts/);
  await assert.rejects(ask({ exitCode: 3, stdout: 'ambiguous' }), /ended with 3/);
});

test('T2-40 the real engine names every known user, also after a change', { skip: real.skip }, async t => {
  const p = await impactProject(t, own({ engine: 'impact', update: ['wz:impact'], ask: ['wz:impact'], timeoutSeconds: 600 })), all = Object.keys(KNOWN);
  real.install(p.home, 'impact');
  const before = filesIn(p.cwd).sort(), r = await p.impact(...all);
  assert.equal(r.exitCode, 0, JSON.stringify(r.errors));
  for (const of of all) assert.deepEqual(p.usersOf(r, of), KNOWN[of], of);
  assert.ok(r.data.unread.includes('notes.xyz'));
  assert.deepEqual(r.data.users.find(u => u.of === 'src/db.ts' && u.file === 'src/site.ts').way, ['src/roles.ts', 'src/page.ts'], 'and the way to it');
  p.write({ 'src/new.ts': "import { lonely } from './lonely';\nexport const x = lonely;\n", 'src/roles.ts': 'export function role(id: string) { return id; }\n', 'src/useA.ts': null });
  const later = await p.impact(...all);
  assert.equal(later.exitCode, 0, JSON.stringify(later.errors));
  assert.deepEqual(all.map(of => p.usersOf(later, of)), [[], [], [user('src/useB.ts', 1)], [user('src/new.ts', 1)]]);
  assert.deepEqual(filesIn(p.cwd).sort(), before.filter(f => !f.endsWith('useA.ts')).concat(path.join(p.cwd, 'src', 'new.ts')).sort(), 'nothing of the engine lies in the project');
});
