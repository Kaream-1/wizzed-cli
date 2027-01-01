'use strict';
// R2-42: the context packet names the files and tests that use the files of the package, the nearest first, and says what the engine cannot see.
const { test } = require('node:test'), assert = require('assert');
const { git, tempFolder } = require('./helpers.js');
const { runProject } = require('./run-project.js');
const { FILES, TOOL, own } = require('./impact-project.js');
const { LIMIT } = require('../core/packet.js');

const TITLE = 'Files and tests that use these paths';
const listOf = text => text.split(`\n## ${TITLE}\n`)[1]?.split('\n## ')[0].split('\n').filter(l => l.startsWith('- ')) ?? null;
async function project(t, packages, { impact = own(), files = {} } = {}) {
  const p = await runProject(t, { packages, change: x => { if (impact) x.impact = impact; } });
  p.commit({ ...FILES, 'tool.js': TOOL, ...files }, 'files'); p.git('push', '-q', 'origin', 'main');
  return { ...p, packet: async name => p.ok(await p.run(name, '--dry')).data.packet };
}

test('T2-42 three users and a test, nearest first, and one through a text that no engine sees', async t => {
  const p = await project(t, { 'p-1': { touches: ['src/db.ts'] }, 'p-lonely': { touches: ['src/lonely.ts'] }, 'p-both': { touches: ['src/*/util.ts', 'src/roles.ts', 'notes.xyz'] }, 'p-new': { touches: ['src/not-there.ts'] }, 'p-any': { touches: [] } });
  const { text, tokens, entries } = await p.packet('p-1'), [reach, ...users] = listOf(text);
  assert.ok(tokens < LIMIT);
  assert.match(reach, /4 users seen of 1 file\. This is no proof.*Not seen: uses through a string \[verified; impact engine own; [0-9a-f]{12}\]$/);
  assert.deepEqual(users.map(l => l.replace(/ \[reported; impact engine own; [0-9a-f]{12}\]$/, '')), ['- src/roles.ts uses src/db.ts', '- src/page.ts uses src/db.ts over 2 steps', '- test/roles.test.ts uses src/db.ts over 2 steps (test)', '- src/site.ts uses src/db.ts over 3 steps']);
  assert.equal(entries.filter(e => e.section === TITLE).length, 5, 'each line stands in the journal');
  // The link through a text is not there, and the packet says that such links are not seen. It never says that nobody uses a file.
  const lonely = listOf((await p.packet('p-lonely')).text);
  assert.equal(lonely.length, 1); assert.match(lonely[0], /No users seen of 1 file\. This is no proof, so search for others too\. Not seen: uses through a string/);
  const both = listOf((await p.packet('p-both')).text);
  assert.match(both[0], /cannot read notes\.xyz/);
  for (const u of ['src/useA.ts uses src/a/util.ts', 'src/useB.ts uses src/b/util.ts', 'src/page.ts uses src/roles.ts']) assert.ok(both.some(l => l.includes(u)), u);
  // Nothing is there yet, or the package may change anything: nobody can be named.
  for (const name of ['p-new', 'p-any']) assert.equal(listOf((await p.packet(name)).text), null, name);
});

test('T2-42 the state of the commit counts, not what lies in the folder, and the session gets the list', async t => {
  const p = await project(t, { 'p-1': { touches: ['src/db.ts', 'p-1/**'] } });
  p.write({ 'src/later.ts': "import { load } from './db';\n" });
  assert.equal(listOf((await p.packet('p-1')).text).some(l => l.includes('later.ts')), false);
  p.ok(await p.run('p-1'));
  const [s] = p.agent.seen('session');
  assert.ok(listOf(s.input).some(l => l.startsWith('- src/roles.ts uses src/db.ts')));
});

test('T2-42 without an engine there is no such part, and a broken one is named and stops nothing', async t => {
  const none = await project(t, { 'p-1': { touches: ['src/db.ts'] } }, { impact: null });
  assert.equal(listOf((await none.packet('p-1')).text), null);
  const broken = await project(t, { 'p-1': { touches: ['src/db.ts'] } }, { files: { mode: 'ask fails' } }), list = listOf((await broken.packet('p-1')).text);
  assert.equal(list.length, 1); assert.match(list[0], /^- not_run: .*ended with 7.*Search for the users yourself/);
});

test('T2-42 a file with 200 users: the nearest stand there, the limit holds, and the rest of the packet keeps its place', async t => {
  const many = Object.fromEntries(Array.from({ length: 200 }, (_, i) => [`src/many/user-${String(i).padStart(3, '0')}.ts`, i < 20 ? "import { load } from '../db';\n" : `import { x } from './user-${String(i % 20).padStart(3, '0')}';\n`]));
  const p = await project(t, { 'p-1': { touches: ['src/db.ts'] } }, { files: { ...many, 'AGENTS.md': '# Rules\n\n## Names\n' } }), { text, tokens } = await p.packet('p-1'), [reach, ...users] = listOf(text);
  assert.ok(tokens < LIMIT, String(tokens));
  assert.match(reach, /204 users seen.*Only the nearest 50 stand here\. The others: wz check --impact <file>/);
  assert.equal(users.length, 50);
  assert.ok(users.slice(0, 21).every(l => !l.includes('steps')) && users.slice(21).every(l => l.includes('over 2 steps')));
  assert.match(text, /\n## Headings of the rules\n- AGENTS\.md: Rules · Names /);
});

test('T2-42 documents come after code at the same distance, and old copies of a plan are left out', async t => {
  const { build } = require('../core/packet.js'), u = (file, steps) => ({ of: 'src/a', file, steps, test: false });
  const root = tempFolder(t); git(root, 'init', '-q', '--template='); git(root, '-c', 'user.name=t', '-c', 'user.email=t@example.invalid', 'commit', '-q', '--allow-empty', '-m', 'start');
  const commit = git(root, 'rev-parse', 'HEAD'), facts = { name: 'p-1', commit, file: { id: 'p-1', title: 'One', goal: '', exclusions: [], touches: ['src/a'], environment: [], source: null }, criteria: [], contradictions: [], outside: [], failed: null, approaches: [], files: [], commits: [], deviations: [], decisions: [], traps: [] };
  const impact = { result: 'answered', engine: 'own', files: ['src/a'], unknown: [], notAsked: [], notSeen: [], users: [u('Archive/x.js', 1), u('a.md', 1), u('z.js', 1), u('b.js', null), u('c.js', null), u('y.js', 2)] };
  const at = { root, profile: { rules: { read: [], stricter: [] }, productPlan: { old: ['Archive/**'] } }, target: { commit: facts.commit } };
  const { text } = await build(at, facts, { impact });
  assert.deepEqual(listOf(text)?.slice(1).map(l => l.split(' ')[1]), ['z.js', 'a.md', 'y.js', 'b.js', 'c.js'], text);
  // y.js uses a file that the package names exactly, so it stands before the nearer users of one that only fits a pattern.
  const wide = { ...facts, file: { ...facts.file, touches: ['src/own', 'src/**'] } }, two = { ...impact, files: ['src/own', 'src/a'], users: [u('near.js', 1), { ...u('y.js', 2), of: 'src/own' }, u('y.js', 1)] };
  assert.deepEqual(listOf((await build(at, wide, { impact: two })).text).slice(1).map(l => l.split(' [')[0]), ['- y.js uses src/own over 2 steps', '- near.js uses src/a']);
});

test('T2-42 files that the package names exactly are asked about first, and their users stand first', () => {
  const { named } = require('../core/packet.js');
  assert.deepEqual(named(['src/z.js', 'src/**'], ['src/a.js', 'src/b.js', 'src/z.js']), ['src/z.js', 'src/a.js', 'src/b.js']);
  assert.deepEqual(named(['src/**'], ['src/b.js', 'src/a.js']), ['src/b.js', 'src/a.js']);
});
