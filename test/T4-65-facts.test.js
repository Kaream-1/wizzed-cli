'use strict';
// R4-65, what the look over all projects takes from which file: what waits for the owner, limits, sessions, and projects that no list names.
const { test } = require('node:test'), assert = require('assert');
const fs = require('fs'), path = require('path');
const { stateProject, NAME } = require('./state-project.js');
const { objectiveRun, ID } = require('./objective-run-project.js');
const { commissionProject, signed } = require('./commission-project.js');
const { look, command, age } = require('../core/overview.js');
const adapters = require('../core/adapters.js');
const cards = require('../core/cards.js');
const halt = require('../core/stop.js');
const journal = require('../core/journal.js');

const [AGENT] = adapters.list().map(a => a.id), LATER = '2099-01-01T00:00:00.000Z';
const store = (p, projects) => { fs.mkdirSync(p.at(), { recursive: true }); fs.writeFileSync(p.at('config.json'), JSON.stringify({ schemaVersion: 1, device: 'here', projects })); };
const put = (file, value) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify(value)); };

test('T4-65 what waits for the owner: a question, a milestone, a severe error, the bans; and a stop file is a warning', async t => {
  const p = await objectiveRun(t); store(p, [{ project: NAME, path: p.cwd }]);
  const card = cards.ask({ project: NAME, objective: ID, key: 'k' }, { about: 'owner', reason: 'account', fact: 'a mail service', question: 'Which mail service?', costOfWaiting: 'nothing' });
  await p.start();
  await journal.append({ project: NAME, objective: ID }, { action: 'milestone', key: `m1@${p.head()}`, phase: 'note', commit: p.head(), result: { milestone: p.plan().milestones[0].id, offered: true, branch: 'b', record: 'r.json' }, exitCode: 0 });
  await halt.severe({ project: NAME }, { key: 'k', component: null, message: 'a file was lost' });
  const file = halt.placesOf(NAME)[1]; put(file, null);
  const entries = (await journal.readAll(NAME)).flatMap(j => j.entries), at = action => entries.find(e => e.action === action).at, data = await look(), [one] = data.projects;
  assert.equal(one.readable, true, JSON.stringify(one.reason));
  const said = kind => one.waiting.find(w => w.kind === kind);
  assert.deepEqual([said('question').text, said('question').at, said('question').command], [card.question, card.at, `wz objective --cards ${ID}`]);
  assert.deepEqual([said('milestone').at, said('stopped').at, said('stopped').command], [at('milestone'), at('severe'), 'wz run --restart']);
  assert.equal(one.warnings.find(w => w.code === 'STOP_REQUESTED').at, fs.statSync(file).mtime.toISOString());
  fs.appendFileSync(p.at('bans.json'), ' x'); assert.deepEqual((await look()).waiting.map(w => [w.kind, w.command]), [['bans', 'wz profile --bans']]);
});

test('T4-65 a commission waits for the owner until it is signed', async t => {
  const p = await commissionProject(t, { sign: false }); store(p, [{ project: NAME, path: p.cwd }]);
  const said = async () => { const [one] = (await look()).projects; assert.equal(one.readable, true, JSON.stringify(one.reason)); return one.waiting.filter(w => w.kind === 'commission').map(w => [w.about, w.text, w.command]); };
  assert.deepEqual(await said(), [['com-1', 'the commission does not count: no decision of the owner accepts it', 'wz commission --page']]);
  signed(p, p.git('rev-parse', 'main')); assert.deepEqual(await said(), []);
});

test('T4-65 limits come from the newest reading that lies there; one from before a reset, a broken one and none are unknown', async t => {
  const p = await stateProject(t), limits = async () => (await look()).limits.find(l => l.agent === AGENT), ledger = p.at('state', 'budget', `${AGENT}.json`), reading = p.at('state', 'guard', AGENT, 'reading.json');
  store(p, []); assert.equal((await limits()).windows, 'unknown');
  const part = (used, at, resetsAt = LATER) => ({ used, resetsAt, at }), budget = (five, week) => put(ledger, { schemaVersion: 1, five, week, weeks: [], holds: [], past: [] });
  budget(part(10, '2026-12-01T10:00:00.000Z'), part(20, '2026-12-01T10:00:00.000Z'));
  put(reading, { at: 0, asking: 0, reading: { schemaVersion: 1, status: 'ok', reason: null, session: null, source: AGENT, at: '2026-12-01T11:00:00.000Z', windows: [{ windowKey: 'five-hour', usedPercent: 33, resetsAt: LATER }] } });
  assert.deepEqual((await limits()).windows.map(w => [w.window, w.usedPercent, w.at]).sort(), [['five-hour', 33, '2026-12-01T11:00:00.000Z'], ['weekly', 20, '2026-12-01T10:00:00.000Z']]);
  budget(part(10, '2026-12-01T12:00:00.000Z', '2026-12-01T12:30:00.000Z'), null);
  assert.deepEqual((await limits()).windows, [{ window: 'five-hour', usedPercent: 'unknown', resetsAt: '2026-12-01T12:30:00.000Z', at: '2026-12-01T12:00:00.000Z' }]);
  fs.rmSync(reading); fs.writeFileSync(ledger, '{'); const bad = await limits(); assert.equal(bad.windows, 'unknown'); assert.match(bad.reason, /cannot be read/);
});

test('T4-65 the newest sessions come from the list of the agent and from the journal of wz, each once', async t => {
  const p = await stateProject(t, { packages: { 'p-1': {} } }), lies = path.join(p.home, '.claude', 'projects', p.cwd.replace(/[^A-Za-z0-9]/g, '-')); store(p, [{ project: NAME, path: p.cwd }]);
  fs.mkdirSync(lies, { recursive: true });
  for (let i = 0; i < 6; i++) { const f = path.join(lies, `by-hand-${i}.jsonl`); fs.writeFileSync(f, ''); fs.utimesSync(f, 1e9 + i, 1e9 + i); }
  const entry = { action: 'session-start', key: 'by-wz', commit: null };
  await journal.append({ project: NAME, package: 'p-1' }, { ...entry, phase: 'intent' }); await journal.append({ project: NAME, package: 'p-1' }, { ...entry, phase: 'result', result: { agent: 'any', step: 'build' }, exitCode: 0 });
  const { sessions } = (await look()).projects[0], ended = (await journal.readAll(NAME)).flatMap(j => j.entries).at(-1).at;
  assert.deepEqual(sessions.newest[0], { agent: 'any', session: 'by-wz', at: ended });
  assert.deepEqual([sessions.newest.slice(1), sessions.more], [[5, 4, 3, 2].map(i => ({ agent: AGENT, session: `by-hand-${i}`, at: new Date((1e9 + i) * 1000).toISOString() })), 2]);
});

test('T4-65 a device without projects says how to add one, a project in work that no list names is named, and --all stands alone', async t => {
  const p = await stateProject(t, { packages: { 'p-1': {} } }), codes = r => [r.exitCode, ...r.warnings.map(w => w.code), ...r.errors.map(e => e.code)];
  assert.deepEqual(codes(await p.wz(null, 'state', '--all')), [0, 'NO_PROJECTS']);
  p.git('checkout', '-q', '-b', 'wz/p-1/1'); p.ok(await p.wz('s', 'claim', 'p-1'));
  const r = await p.wz(null, 'state', '--all'); assert.deepEqual([codes(r), r.data.notListed], [[0, 'NO_PROJECTS', 'PROJECT_NOT_LISTED'], [NAME]]);
  for (const words of [['p-1'], ['--verify'], ['--answer', 'k', 'adopt']]) assert.deepEqual(codes(await p.wz(null, 'state', '--all', ...words)), [2, 'WRONG_USE']);
  assert.deepEqual(['2026-12-01T00:00:30Z', '2026-12-01T00:00:00Z', '2026-11-30T21:00:00Z', '2026-11-20T00:00:00Z', null].map(x => age(x, Date.parse('2026-12-01T00:01:00Z'))), ['just now', '1 minute ago', '3 hours ago', '11 days ago', 'age unknown']);
  assert.equal((await command()).exitCode, 0);
});
