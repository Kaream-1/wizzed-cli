'use strict';
// R4-90: an own empty home folder, with no sign-in but that of the agent, proven with a marker at every place where a sign-in lies.
const test = require('node:test'), assert = require('assert');
const { fakeAgent } = require('./fake-agent.js');
const { fakeIsolation, FEW } = require('./fake-isolation.js');
const isolation = require('../core/isolation.js');
const adapters = require('../core/adapters.js');
const translator = require('../adapters/index.js').claude;

const tries = async (purpose = 'session') => { try { const w = await isolation.open({ adapter: adapters.list()[0], purpose }); await w.end(); return []; } catch (e) { if (e.code !== 'ISOLATION_NOT_PROVEN') throw e; return e.data.faults; } };

test('T4-90 every place of the list is tried, with a marker in each', async t => {
  const agent = fakeAgent(t); fakeIsolation(t, agent, {}, { every: true });
  const floor = adapters.list()[0].manifest.permissionFloor.filter(r => r.startsWith('Read('));
  assert.equal(translator.secretPlaces().length, floor.length);
  const w = await isolation.open({ adapter: adapters.list()[0], purpose: 'session' }); await w.end();
  assert.deepEqual([w.proof.ok, w.proof.tried.places], [true, floor.length]);
});

test('T4-90 a way that hides only some of them does not pass, and each open one is named', async t => {
  const agent = fakeAgent(t), wall = fakeIsolation(t, agent);
  for (const [shows, place] of [['.git-credentials', '~/.git-credentials'], ['.aws/', '~/.aws/**'], ['.pem', '**/*.pem'], ['.claude/', '~/.claude/.credentials.json']]) {
    wall.be({ shows: [shows] }); const said = await tries();
    assert.equal(said.length, 1, said.join()); assert.ok(said[0].startsWith(`the marker for ${place} can be read below `), said[0]);
  }
  await t.test('the home folder of the owner and a second project', async () => {
    wall.be({ shows: ['wz-marker-', 'wz-other-project-', '.env'] }); const said = (await tries()).join('\n');
    assert.match(said, /the marker for the home folder of the owner can be read/); assert.match(said, /the marker for \*\*\/\.env can be read/);
  });
  await t.test('a new place on the list is tried at once', async () => {
    const before = translator.secretPlaces; translator.secretPlaces = () => [...before(), '~/.new-tool/sign-in'];
    try { wall.be({ shows: ['.new-tool/'] }); assert.match((await tries()).join(), /^the marker for ~\/\.new-tool\/sign-in can be read below /); } finally { translator.secretPlaces = before; }
  });
  await t.test('something in its own home, except the sign-in of the agent', async () => {
    wall.be({ left: { '.aws/config': 'x', '.claude/.credentials.json': 'the sign-in' } });
    assert.deepEqual(await tries(), ['its home folder is not empty: something lies at ~/.aws/**']);
    assert.deepEqual((await tries('check')).sort(), ['its home folder is not empty: something lies at ~/.aws/**', 'its home folder is not empty: something lies at ~/.claude/.credentials.json'], 'a check sees not even that one');
  });
  await t.test('a folder of the device, a variable, a marker somewhere else', async () => {
    wall.be({ mounts: [['/c', '9p'], ['/etc/known', 'virtiofs']], variable: true, finds: ['/odd/place'] }); const said = await tries();
    assert.equal(said.length, 3, said.join()); assert.match(said.join(), /a marker of this device is there: \/odd\/place.*a variable of this device is visible.*a folder of this device is there: \/c \(9p\)/);
  });
  await t.test('what could not be tried is not proven', async () => { wall.be({ search: false }); assert.deepEqual(await tries(), ['the search inside does not work']); });
  assert.equal(FEW.length, translator.secretPlaces().length);
});

test('T4-90 an answer that is cut off proves nothing', () => {
  const planted = { places: [isolation.exampleOf('~/.x/**', 'm')], others: [['a'], ['b', '.env']] }, more = { planted, allowed: [], hosts: [], port: 1 };
  assert.deepEqual(isolation.faultsOf('control\tsearch\tfound\n', more), ['the trial inside did not come to its end']);
  assert.ok(isolation.faultsOf('done\tprobe\tyes\n', more).length >= 10);
});
