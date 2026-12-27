'use strict';
// R3-23: a level rises only by a decision of the owner. It falls by itself, outside the range of versions and after a severe error.
const test = require('node:test'), assert = require('assert');
const fs = require('fs'), path = require('path');
const { tempFolder, filesIn, git } = require('./helpers.js');
const { makeProject } = require('./sample-project.js');
const { as, here } = require('./owner.js');
const { pack, practice, prints, write, component } = require('./pack-project.js');
const adapters = require('../core/adapters.js');
const journal = require('../core/journal.js');
const levels = require('../core/levels.js');
const packs = require('../core/packs.js');
const { read } = require('../core/profile.js');

const AT = '2026-12-20T10:00:00.000Z', RANGE = '>=3.0 <4';
const said = (field, id, to, more) => ({ type: 'level', by: 'owner', decision: 'accept', at: AT, details: { [field]: id, from: 1, to, range: RANGE, ...more } });
const worth = (value, records = [], version = '3.1') => levels.ofPack(value, { records, version }).level;
const TWO = pack('p', { level: 2 });

test('T3-23 a file cannot raise a level, and a decision only up to what the file proves', () => {
  assert.deepEqual([worth(TWO), worth(TWO, [said('pack', 'p', 2)]), worth(pack('p', { level: 3 }), [said('pack', 'p', 2)]), worth(TWO, [said('pack', 'p', 3)])], [1, 2, 2, 2]);
  assert.equal(worth(TWO, [said('pack', 'other', 2)]), 1, 'the decision is about another pack');
  assert.equal(worth(TWO, [{ ...said('pack', 'p', 2), by: 'agent' }]), 1);
  assert.equal(worth(TWO, [{ ...said('pack', 'p', 2), decision: 'reject' }]), 1);
  assert.equal(worth(TWO, [said('pack', 'p', 2), said('pack', 'p', 0)]), 0, 'the newest decision counts');
  assert.equal(worth(pack('p', { proof: [] })), 0, 'nothing shows that it worked');
  const law = more => worth(pack('p', { type: 'industry', versions: null, level: 1, ...more }), [], null);
  assert.deepEqual([law(), law({ qualifiedPerson: 'A. Person' })], [0, 1]);
  assert.equal(worth(practice('p'), [], null), 1, 'a practice needs no version');
});

test('T3-23 a level falls by itself outside the range of versions', () => {
  const yes = [said('pack', 'p', 2)];
  assert.deepEqual([worth(TWO, yes, '4.0'), worth(TWO, yes, null), worth(TWO, [], '4.0')], [1, 1, 0]);
  const renewed = pack('p', { level: 2, versions: { ...TWO.versions, tested: '4.1', range: '>=4 <5' } });
  assert.equal(worth(renewed, yes, '4.1'), 1, 'the owner decided about another range');
});

test('T3-23 a component is worth its weakest pack, and falls after each severe error', () => {
  const c = component('shop', { familiar: false }), of = (list, severe = [], records = []) => levels.ofComponent(c, { records, severe, levels: list.map(level => ({ id: `p${level}`, level, why: 'x' })) }).level;
  const later = '2026-12-21T10:00:00.000Z', earlier = '2026-12-19T10:00:00.000Z';
  assert.deepEqual([of([]), of([2, 1]), of([2], [later]), of([1], [later, later, later])], [0, 1, 1, 0]);
  assert.deepEqual([of([2], [earlier], [said('component', 'shop', 2)]), of([2], [later], [said('component', 'shop', 2)])], [2, 1], 'only what came after the decision');
  assert.equal(levels.ofComponent(component('known'), { records: [], levels: [] }).level, 1);
});

test('T3-23 who may set a level, in a real project', async t => {
  const home = tempFolder(t), cwd = makeProject(tempFolder(t), (p, folder) => {
    p.components = [component('shop', { familiar: false, packs: ['p'] }), component('desk', { familiar: false, packs: ['p'] })];
    p.needs = {}; p.checks = []; delete p.impact; delete p.documents; delete p.entryPoints;
    write(folder, TWO);
  });
  const p = { cwd, home }, words = (to, ...more) => ['profile', '--level', to, '--pack', 'p', '--reason', 'Built two shops with it', ...more];
  const stored = () => { const place = path.join(home, '.wizzed', 'records', 'decisions'); return fs.existsSync(place) ? filesIn(place) : []; };
  const before = { HOME: process.env.HOME, USERPROFILE: process.env.USERPROFILE };
  Object.assign(process.env, { HOME: home, USERPROFILE: home });
  t.after(() => { for (const [name, value] of Object.entries(before)) if (value === undefined) delete process.env[name]; else process.env[name] = value; });
  const at = async () => ({ root: cwd, ...await read(cwd) });
  const now = async () => { const a = await at(), l = await levels.present(a, await packs.all(cwd, a.target.commit)); return [l.packs[0].level, ...l.components.map(c => c.level)]; };

  await t.test('an agent is refused: a script, and a session of an adapter at a terminal', async () => {
    const [{ id }] = adapters.list();
    for (const r of [await as(p, words('2'), { person: [] }), await as(p, words('2'), { env: { WZ_AGENT: id, WZ_SESSION: 's-1' } })]) assert.deepEqual([r.exitCode, r.errors[0].code], [3, 'NO_PERSON']);
    assert.deepEqual([stored(), await now()], [[], [1, 1, 1]]);
  });
  await t.test('the owner raises it: one record, and the level counts', async () => {
    const r = await as(p, words('2')), { decision: d } = r.data;
    assert.equal(r.exitCode, 0, JSON.stringify(r.errors));
    assert.match(r.shown, /Level of the pack p in example-tool: from 1 to 2/);
    assert.deepEqual([d.type, d.by, d.package, d.details], ['level', 'owner', null, { pack: 'p', from: 1, to: 2, range: RANGE, proof: 'Built two shops with it' }]);
    assert.deepEqual([stored().length, await now()], [1, [2, 2, 2]]);
  });
  const person = here(t), set = async options => levels.set(await at(), { reason: 'x', ...options });
  await t.test('more than the file proves is refused, and nobody is asked', async () => {
    await assert.rejects(set({ level: '3', pack: 'p' }), { code: 'LEVEL_REFUSED', message: /would stay at 2: pack\.json says so/ });
    assert.deepEqual([person.shown, stored().length], [[], 1]);
  });
  await t.test('a request that is not complete is wrong use', async () => {
    for (const wrong of [{ level: '4', pack: 'p' }, { level: '1' }, { level: '1', pack: 'p', component: 'shop' }, { level: '1', pack: 'p', reason: ' ' }, { level: '1', pack: 'none' }, { level: '1', component: 'none' }]) await assert.rejects(set(wrong), { code: 'WRONG_USE' }, JSON.stringify(wrong));
    for (const more of [['--level', '1', '--gaps'], ['--reason', 'x']]) assert.equal((await as(p, ['profile', ...more])).errors[0].code, 'WRONG_USE', more.join(' '));
  });
  await t.test('an answer other than yes records nothing', async () => {
    person.says = false;
    await assert.rejects(set({ level: '1', pack: 'p' }), { code: 'NOT_AGREED' });
    person.says = true;
    assert.equal(stored().length, 1);
  });
  await t.test('a severe error lowers the component that it names, until the owner decides again', async () => {
    await journal.append({ project: 'example-tool' }, { action: 'severe', key: 'x', phase: 'result', result: { component: 'shop' } });
    assert.deepEqual(await now(), [2, 1, 2]);
    await journal.append({ project: 'example-tool' }, { action: 'severe', key: 'y', phase: 'result' });
    assert.deepEqual(await now(), [2, 0, 1], 'without a name it concerns all');
    await set({ level: '2', component: 'shop' });
    assert.deepEqual(await now(), [2, 2, 1]);
  });
  await t.test('the project moves to a version outside the range', async () => {
    git(cwd, 'checkout', '-q', 'main');
    write(cwd, { ...TWO, versions: { ...TWO.versions, probe: prints('tool 4.0') } });
    git(cwd, 'add', '-A'); git(cwd, 'commit', '-qm', 'newer tool');
    assert.deepEqual((await now()).slice(0, 2), [1, 1]);
  });
});
