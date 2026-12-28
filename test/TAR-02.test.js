'use strict';
// AR-02: a session that needs a change elsewhere writes a request. wz makes one package of it, and the session touches nothing outside its own.
const { test } = require('node:test'), assert = require('assert');
const { objectiveRun, P } = require('./objective-run-project.js');

const file = (name, text = `${name}\n`) => ({ files: { [`src/export/${name}.txt`]: text } });
const asks = (where, more = 'the total is missing there') => ({ ...file('one'), message: `Work\n\nRequest (${where}): ${more}` });
const list = [{ touches: ['src/export/one.txt'] }];

test('AR-02 one request leads to one package, which comes first', async t => {
  const p = await objectiveRun(t, { list, work: [asks('src/export/total.txt'), file('total'), file('one', 'one with total\n')] });
  const r = p.ok(await p.loop()), [own, asking] = p.plan().milestones[0].packages;
  assert.match(own.id, /^obj-1-req-[0-9a-f]{6}$/);
  assert.deepEqual([p.plan().milestones[0].packages.length, own.touches, asking.id, asking.needs, r.data.integrated], [2, ['src/export/total.txt'], P(1), [own.id], [own.id, P(1)]]);
  assert.equal(p.agent.seen('plan').length, 0, 'no session plans what the request says already');
  const status = (await p.wzObjective([], { status: true })).data.objectives[0].replans;
  assert.equal(status.tried, 0, 'and it does not count as planned again');
  const tip = (await p.see()).state.packages.get(P(1)).at.commit;
  assert.deepEqual(p.git('log', '--no-merges', '--author=session', '--format=', '--name-only', tip, '--', 'src/export/total.txt').split('\n').filter(Boolean).length, 1, 'only its own package wrote the file');
});

test('AR-02 outside the mandate the request is a question for the owner', async t => {
  const p = await objectiveRun(t, { list, work: [asks('src/menu/a.txt'), { files: { 'src/menu/a.txt': 'menu\n' } }, file('one', 'ready\n')] });
  await p.loop();
  const [card] = (await p.cards()).open;
  assert.deepEqual([card.about, card.package, p.plan().revision], ['plan', P(1), 1]);
  await p.answer(card.id, 'allow');
  assert.equal(p.ok(await p.loop()).data.done, 2);
  assert.equal(p.show('src/menu/a.txt'), 'menu');
});
