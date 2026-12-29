'use strict';
// R4-37: the decision records form one register. Planted: two contradicting decisions from two sessions, a replaced one, and one without a topic, which is refused.
const { test } = require('node:test'), assert = require('assert');
const register = require('../core/decision-register.js');
const { overlap } = require('../core/patterns.js');
const { objectiveProject, contract, json, CONTRACT } = require('./objective-project.js');
const { objectiveRun, P } = require('./objective-run-project.js');
const { SMALL } = require('./design-record.js');

const record = (title, topic, paths, more = '') => `# ${title}\n\nTopic: ${topic}\nPaths: ${paths}\n${more}\nChosen: ${title}\n`;
const FILES = 'src/export/files.md', BASE = 'src/export/base.md';
const TWO = [[BASE, record('Rows lie in a data base', 'storage', 'src/export/data/**')], [FILES, record('Rows lie in files', 'storage', 'src/export/data/rows.js, src/other/**')]];
const states = list => Object.fromEntries(list.map(e => [e.file, e.status]));

test('T4-37 patterns overlap if one path can fit both', () => {
  const yes = [['a/**', 'a/b/c.js'], ['a/*.js', 'a/b*'], ['**/x.js', 'a/**'], ['a', 'a'], ['*/b', 'a/*']], no = [['a/**', 'b/**'], ['a/*.js', 'a/b/c.js'], ['a/*.js', 'a/*.ts'], ['a', 'ab']];
  for (const [a, b] of yes) assert.ok(overlap(a, b) && overlap(b, a), `${a} and ${b}`);
  for (const [a, b] of no) assert.ok(!overlap(a, b) && !overlap(b, a), `${a} and ${b}`);
});

test('T4-37 one topic and shared paths are a conflict; another topic, other paths or a replaced record are none', () => {
  const [found, ...more] = register.conflicts(register.build(TWO));
  assert.deepEqual([more, found.topic, [...found.files].sort(), found.paths], [[], 'storage', [BASE, FILES].sort(), ['src/export/data/**', 'src/export/data/rows.js']]);
  assert.equal(register.touching([found], ['src/export/data/x.js']).length, 1);
  assert.equal(register.touching([found], ['src/export/view/**']).length, 0);

  const none = (what, ...texts) => assert.deepEqual(register.conflicts(register.build(texts)), [], what);
  none('another topic', TWO[0], [FILES, TWO[1][1].replace('Topic: storage', 'Topic: names')]);
  none('other paths', TWO[0], [FILES, TWO[1][1].replace('src/export/data/rows.js, ', '')]);
  none('only proposed', TWO[0], [FILES, `${TWO[1][1]}\nStatus: proposed\n`]);
  none('marked as replaced', [BASE, `${TWO[0][1]}\nStatus: replaced\n`], TWO[1]);
  // What an active decision replaces no longer counts, whatever its own line says. The name is enough, a link and the whole path too.
  for (const name of ['base.md', BASE, '[the old one](base.md)', '`./base.md`']) {
    const all = register.build([TWO[0], [FILES, `${TWO[1][1]}\nReplaces: ${name}\n`]]);
    assert.deepEqual([states(all), all.find(e => e.file === BASE).replacedBy, register.conflicts(all)], [{ [BASE]: 'replaced', [FILES]: 'active' }, FILES, []], name);
  }
  // A proposal replaces nothing yet. An old record without a topic is history, and no part of the register.
  assert.equal(states(register.build([TWO[0], [FILES, `${TWO[1][1]}\nStatus: proposed\nReplaces: base.md\n`]]))[BASE], 'active');
  assert.deepEqual(register.build([['old.md', '# Old\n\nChosen: this\n']]), []);
});

test('T4-37 a new record without a topic, paths or a known status is refused, and a new name for an old topic is a warning', async t => {
  const p = await objectiveProject(t), at = 'docs/decisions/pictures.md', old = 'docs/decisions/old.md';
  p.commit({ [old]: record('Pictures are small', 'picture-files', 'src/small/**') });
  p.git('checkout', '-q', '-b', 'draft');
  const look = async text => { p.write({ [CONTRACT]: json(contract(c => { c.approved = false; })), [at]: text }); const r = await p.check(); return { errors: r.errors.map(e => [e.code, e.message.replace(/^[^ ]+ /, '')]), warnings: r.warnings.filter(w => w.code === 'TOPIC_NEW').map(w => w.message) }; };
  assert.deepEqual((await look(SMALL.replace(/^Topic:.*\n/m, ''))).errors, [['DECISION_REFUSED', 'does not say "Topic: <short-name>", so nobody would see that another decision contradicts it']]);
  assert.match(String((await look(SMALL.replace(/^Paths:.*\n/m, ''))).errors), /^DECISION_REFUSED,does not say which files it concerns/);
  assert.match(String((await look(SMALL.replace('Status: active', 'Status: perhaps'))).errors), /^DECISION_REFUSED,the status "perhaps" is none of: proposed, active, replaced/);
  assert.match(String((await look(SMALL.replace('Topic: pictures', 'Topic: Our pictures'))).errors), /is no short name/);
  assert.match(String((await look(SMALL.replace('Replaces: nothing', 'Replaces: gone.md'))).errors), /replaces "gone\.md", and there is no record/);
  const near = await look(SMALL.replace('Topic: pictures', 'Topic: picture-file'));
  assert.deepEqual(near.errors, []);
  assert.match(String(near.warnings), /the topic "picture-file" is new\. Similar ones are there already: picture-files/);
  assert.deepEqual(await look(SMALL.replace('Topic: pictures', 'Topic: picture-files').replace('Replaces: nothing', 'Replaces: old.md')), { errors: [], warnings: [] });
});

test('T4-37 two sessions decide the opposite: work on these files waits for one answer, other work goes on', async t => {
  const touches = [[BASE], [FILES], ['src/export/data/**'], ['src/export/view/**']], view = { files: { 'src/export/view/a.txt': 'a\n' } };
  const p = await objectiveRun(t, { list: touches.map(x => ({ touches: x })), work: [...TWO.map(([file, text]) => ({ files: { [file]: text } })), view, { files: { 'src/export/data/a.txt': 'b\n' } }] });
  // The run ends without a fault of any package: package 3 is left, and it waits for the card.
  let r = await p.loop();
  assert.deepEqual([r.data.integrated, r.data.stopped, r.errors.map(e => e.code)], [[P(1), P(2), P(4)], [], ['NOTHING_OFFERED']], r.text);
  const { open: [card, ...more] } = await p.cards();
  assert.deepEqual([more, r.data.cards, card.about, card.blocks, card.files], [[], [card.id], 'decisions', [P(3)], [FILES, BASE]]);
  assert.match(card.proof.join('\n'), /^First: src\/export\/files\.md, Rows lie in files: Rows lie in files\nSecond: src\/export\/base\.md, Rows lie in a data base/);
  assert.match((await p.see()).packages.find(x => x.package === P(3)).why.join(), /two decisions about "storage" contradict each other/);
  // Asked once, and nothing begins without the answer.
  await p.loop();
  assert.deepEqual([(await p.cards()).open.length, p.agent.seen('session').length], [1, 3]);
  await p.answer(card.id, 'first');
  r = p.ok(await p.loop());
  assert.deepEqual([r.data.integrated, (await p.cards()).open], [[P(3)], []]);
  assert.deepEqual(states(await register.at(p.cwd, p.head(), register.settledBy(require('../core/cards.js').all('example-tool', (await p.see()).known.decisions)))), { [BASE]: 'replaced', [FILES]: 'active' });
});
