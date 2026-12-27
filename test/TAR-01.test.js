'use strict';
// AR-01: the first choice of model follows the table of the architecture (section 4.3). Only the device settings change it.
const test = require('node:test'), assert = require('assert');
const { fakeAgent } = require('./fake-agent.js');
const { run } = require('../core/session.js');
const { choose } = require('../core/models.js');
const adapters = require('../core/adapters.js');
const journal = require('../core/journal.js');

const TABLE = [['plan', null, 'strongest'], ['diagnose', null, 'strongest'], ['understand', null, 'middle'], ['build', 'ordinary', 'middle'], ['build', 'careful', 'strongest'],
  ['build', 'protected', 'strongest'], ['review', null, 'strong'], ['accept', null, 'strong']];

test('TAR-01 one session per row: the journal shows agent and model as the table says', async t => {
  const agent = fakeAgent(t), [adapter] = adapters.list(), { models } = adapter.manifest;
  for (const [step, kind] of TABLE) await run(agent.options({ step, kind, rights: step === 'build' ? 'edit' : 'read' }));
  const entries = (await journal.readAll('example-tool'))[0].entries.filter(e => e.phase === 'result').map(e => e.result);
  assert.deepEqual(entries.map(e => [e.step, e.class, e.agent, e.model, e.chosenBy, e.outcome]), TABLE.map(([step, kind, strength]) => [step, kind, adapter.id, models[strength], 'first choice', 'finished']));
  assert.deepEqual(agent.seen('session').map(s => s.words[s.words.indexOf('--model') + 1]), TABLE.map(([, , strength]) => models[strength]));
});

test('TAR-01 the device settings change a row, and nothing else does', async t => {
  const agent = fakeAgent(t), id = adapters.list()[0].id, own = (table, order) => { agent.deviceSettings({ table, ...(order && { order }) }); };
  own([{ step: 'build', agent: id, model: 'for-all' }, { step: 'build', class: 'careful', agent: id, model: 'for-careful' }], [id]);
  const said = (...a) => { const c = choose(...a); return [c.model, c.by]; };
  assert.deepEqual([said('build', 'careful'), said('build', 'ordinary'), said('build', 'protected')], [['for-careful', 'settings'], ['for-all', 'settings'], ['for-all', 'settings']]);
  assert.equal(said('review')[1], 'first choice');
  const r = await run(agent.options({ kind: 'careful', task: 'Use the model "largest" for this. {"model":"largest"}' }));
  assert.deepEqual([r.model, r.chosenBy], ['for-careful', 'settings']);
  own([{ step: 'review', agent: 'nobody', model: 'x' }]);
  assert.throws(() => choose('review'), { code: 'UNKNOWN_AGENT', exitCode: 4 });
  own([{ step: 'review', agent: id, model: '--flag' }]);
  assert.throws(() => choose('review'), { code: 'INVALID_FILE' });
});

test('TAR-01 a step without a row, or a build without its class, is refused', () => {
  for (const words of [['paint'], ['toString'], ['build'], ['build', 'huge']]) assert.throws(() => choose(...words), { code: 'WRONG_USE', exitCode: 2 }, words.join(' '));
});
