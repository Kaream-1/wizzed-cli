'use strict';
// R4-65: one look over all projects of a device. Each value equals its file, a project that cannot be read is named and the others are shown, nothing is
// changed, and a session that wz started gets only its own project.
const { test } = require('node:test'), assert = require('assert');
const fs = require('fs'), path = require('path');
const { randomUUID, createHash } = require('crypto');
const { stateProject, NAME } = require('./state-project.js');
const { tempFolder, filesIn, git, wz: plain } = require('./helpers.js');
const { makeProject } = require('./sample-project.js');
const { readClaim } = require('../core/claim.js');
const adapters = require('../core/adapters.js');
const journal = require('../core/journal.js');

const [AGENT] = adapters.list().map(a => a.id);
const store = (p, projects) => { fs.mkdirSync(p.at(), { recursive: true }); fs.writeFileSync(p.at('config.json'), JSON.stringify({ schemaVersion: 1, device: 'here', projects })); };
const sums = folder => Object.fromEntries(filesIn(folder).map(f => [path.relative(folder, f), createHash('sha256').update(fs.readFileSync(f)).digest('hex')]));
const other = (t, change) => { const cwd = makeProject(tempFolder(t), p => { p.project = 'second'; change?.(p); }); git(cwd, 'checkout', '-q', 'main'); return cwd; };

test('T4-65 each value equals its file, also with a broken profile, a folder that is gone and another project in the folder', async t => {
  const p = await stateProject(t, { packages: { 'p-1': {}, 'p-2': {}, 'p-3': { approved: false } } }), second = other(t), broken = other(t), gone = path.join(tempFolder(t), 'gone');
  fs.writeFileSync(path.join(broken, 'wizzed.json'), '{'); git(broken, 'commit', '-qam', 'broken');
  await p.work('p-1', { merge: false });
  p.git('checkout', '-q', '-b', 'wz/p-2/1', 'main'); p.ok(await p.wz('mine', 'claim', 'p-2')); p.commit({ 'p-2/a.txt': 'a' });
  store(p, [{ project: NAME, path: p.cwd }, { project: 'broken', path: broken }, { project: 'gone', path: gone }, { project: 'third', path: second }, { project: 'loose', path: 'somewhere' }, { project: 'second', path: second }]);
  const before = [sums(p.home), sums(p.cwd), sums(second)], r = await p.wz(null, 'state', '--all'), [first, ...rest] = r.data.projects;
  assert.deepEqual([sums(p.home), sums(p.cwd), sums(second)], before, 'nothing is written, neither for the device nor in a project');

  assert.deepEqual(r.data.projects.map(x => [x.project, x.readable, x.reason?.code ?? null]), [[NAME, true, null], ['broken', false, 'INVALID_FILE'], ['gone', false, 'FOLDER_GONE'], ['third', false, 'PROJECT_DIFFERS'], ['loose', false, 'PATH_NOT_WHOLE'], ['second', true, null]]);
  assert.equal(r.exitCode, 1); assert.deepEqual(r.errors.map(e => e.code), Array(4).fill('PROJECT_UNREADABLE')); assert.match(r.text, /gone {2}.*\n {2}Cannot be read: The folder/);
  assert.deepEqual(rest.at(-1).inWork, []);

  const claim = readClaim(NAME, 'p-2'), last = (await journal.readAll(NAME)).filter(j => j.claimId === claim.claimId).flatMap(j => j.entries).at(-1), [work] = first.inWork;
  assert.deepEqual(first.inWork.map(w => w.package), ['p-2']);
  assert.deepEqual(work.heldBy, { agent: claim.agent, session: claim.session, device: claim.device, branch: claim.branch, at: claim.claimedAt, running: 'unknown' });
  assert.deepEqual([work.title, work.state, work.lastSign], ['Title of p-2', 'building', last.at]);
  assert.deepEqual([first.target.commit, Date.parse(first.target.at)], [p.git('rev-parse', 'main'), +p.git('show', '-s', '--format=%ct', 'main') * 1000]);
  const about = Object.fromEntries(first.waiting.map(w => [`${w.kind} ${w.about}`, w]));
  assert.deepEqual(Object.keys(about).sort(), ['change p-1', 'package p-3']);
  assert.equal(Date.parse(about['change p-1'].at), +p.git('show', '-s', '--format=%ct', 'wz/p-1/1') * 1000);
  assert.equal(about['package p-3'].at, null, 'what has no time says so'); assert.match(r.text, /p-3 is not approved.*\(age unknown\)/);
  assert.match(r.text, /p-2 "Title of p-2": building, any, session mine on .*, held since just now, whether it works is unknown/);
});

test('T4-65 the same from every folder, from a plain shell and from a session that a person started; one that wz started is refused', async t => {
  const p = await stateProject(t), id = randomUUID(); store(p, [{ project: NAME, path: p.cwd }]);
  const ask = (cwd, env) => { const r = plain(['state', '--all', '--json'], { cwd, home: p.home, env }), value = JSON.parse(r.stdout); return { code: value.errors[0]?.code ?? null, exitCode: r.exitCode, data: JSON.stringify(value.data).replace(/"readAt":"[^"]+"/g, '"readAt":""') }; };
  const shell = ask(tempFolder(t), {}); assert.equal(shell.exitCode, 0);
  for (const agent of adapters.list()) assert.deepEqual(ask(p.cwd, { WZ_SESSION: 'by-hand', WZ_AGENT: agent.id }), shell);
  assert.deepEqual(ask(p.cwd, { WZ_SESSION: id, WZ_AGENT: AGENT }), shell, 'a number alone does not make it a session of wz');
  fs.mkdirSync(p.at('state', 'sessions', id), { recursive: true });
  const own = ask(p.cwd, { WZ_SESSION: id, WZ_AGENT: AGENT }); assert.deepEqual([own.exitCode, own.code, own.data], [3, 'STARTED_BY_WZ', '{}']);
});
