'use strict';
// R4-39: the work is compared with the contract and the first plan. Planted: an extra function, slow growth, and a package without an item. A refactoring that the
// package needs stays quiet.
const { test } = require('node:test'), assert = require('assert');
const { branchProject, P, ID, PLAN } = require('./objective-branch-project.js');
const { objectiveRun } = require('./objective-run-project.js');
const { pack, criterion } = require('./objective-project.js');
const scope = require('../core/scope.js');
const branch = require('../core/objective-branch.js');
const { see } = require('../core/scheduler.js');

const MANIFEST = 'src/export/package.json', LIST = `const fs = require('fs'), d = 'src/export'; for (const f of fs.existsSync(d) ? fs.readdirSync(d) : []) for (const [, n] of fs.readFileSync(d + '/' + f, 'utf8').matchAll(/^command (\\S+)/gm)) console.log(n);`;
const compare = (at, more) => see(at).then(seen => { const { contract, plan } = seen.known.objectives.find(o => o.id === ID); return scope.compare(at, ID, { contract, plan, stand: seen.stands.get(ID) }, more); });
const fresh = found => found.fresh.map(f => [f.kind, f.name, f.excluded]);
// The commands are described, because the final check asks for that. A design is something else: contract, plan or decision.
const GUIDE = 'src/export/guide.md', FILES = { 'src/export/base.txt': 'first\ncommand old\n', [GUIDE]: 'The commands are old, send and surprise.\n', [MANIFEST]: '{"dependencies":{"left":"1.0.0"}}\n' };
const project = (t, packages, more = {}) => branchProject(t, { planned: x => { x.milestones[0].packages = packages; }, files: FILES, ...more, profile: x => { x.entryPoints = [process.execPath, '-e', LIST]; x.documents = [{ kinds: ['reference'], components: ['app'], paths: [GUIDE] }]; } });

test('T4-39 how much grew: packages always, lines only when the first plan is there in full', () => {
  const first = new Set(['a', 'b', 'c']), part = (now, lines) => scope.growthOf(first, new Set(now), new Map(lines));
  assert.equal(part(['a', 'b', 'c'], []).part, 0);
  assert.equal(scope.stepOf(part(['a', 'b', 'c', 'd'], []).part), 0, 'exactly a third is not more than a third');
  assert.equal(scope.stepOf(part(['a', 'b', 'c', 'd', 'e'], []).part), 2);
  assert.equal(part(['a', 'b', 'c', 'd'], [['a', 10], ['d', 900]]).lines.first, null);
  const lines = part(['a', 'b', 'c', 'd'], [['a', 10], ['b', 10], ['c', 10], ['d', 15]]);
  assert.deepEqual([lines.lines, lines.part], [{ first: 30, now: 45 }, 0.5]);
  assert.equal(part(['a', 'b'], []).part, 0, 'a smaller plan is no growth');
});

test('T4-39 an extra function, a new part and a package without an item are named; what is designed and a refactoring are not', async t => {
  const p = await project(t, [pack(P(1), { goal: 'The command "send" writes the file' }), pack(P(2), { acceptance: [criterion('a2')] }), pack(P(3), { acceptance: [criterion('tidy')] })]);
  // The package names "send". The refactoring moves a command to another file.
  await p.integrated(1, { 'src/export/send.txt': 'command send\ncommand old\n', 'src/export/base.txt': 'first\n' });
  const quiet = await p.as(null, at => compare(at));
  assert.deepEqual([quiet.fresh, quiet.unread, quiet.part, quiet.unlinked, quiet.beyond, quiet.commit], [[], null, 0, [P(3)], [], p.head()]);
  assert.deepEqual(scope.cardsFor('example-tool', ID, quiet), []);

  const { tip } = await p.integrated(2, { 'src/export/two.txt': 'command surprise\n' }, { review: { beyondScope: [{ what: 'It adds a second way out', path: 'src/export/two.txt' }] } });
  const found = await p.as(null, at => compare(at, { reviews: require('../core/trace.js').reviewsOf('example-tool', tip) }));
  assert.deepEqual([fresh(found), found.beyond], [[['entry point', 'surprise', false]], [{ package: P(2), what: 'It adds a second way out', path: 'src/export/two.txt' }]]);
  assert.deepEqual(scope.lines(found), [`${P(3)} serves no acceptance item`, 'New and in no design: entry point surprise', `${P(2)} does more than was asked: It adds a second way out (src/export/two.txt)`, 'Growth against the first plan: 0 % (packages 3 → 3)']);
  assert.deepEqual(scope.cardsFor('example-tool', ID, found), [], 'the reviewer and the page say it, no card');
});

test('T4-39 what the contract excludes becomes a card', async t => {
  const p = await project(t, [pack(P(1)), pack(P(2))], { agreed: c => { c.exclusions = ['The command surprise']; } });
  await p.integrated(1, { 'src/export/two.txt': 'command surprise\n' });
  const found = await p.as(null, at => compare(at)), cards = scope.cardsFor('example-tool', ID, found);
  assert.deepEqual([fresh(found), cards.map(c => [c.about, c.blocks])], [[['entry point', 'surprise', true]], [['growth', []]]]);
  assert.match(cards[0].question, /"surprise" is new, and the contract excludes it/);
});

test('T4-39 slow growth: more than a third above the first plan is one card, and "stop" lets nothing new begin', async t => {
  const p = await objectiveRun(t, { list: [{}, {}, {}], agreed: c => { c.mandate.maxPackages = 9; } });
  await p.start();
  const add = n => p.as(at => { const next = p.plan(); next.revision++; next.changes.push({ revision: next.revision, at: new Date().toISOString(), what: `one more: ${n}`, why: 'it is needed' }); next.milestones[0].packages.push(pack(P(n))); return branch.savePlan(at, ID, next, `One more: ${n}`); });
  const cards = () => p.as(async at => scope.cardsFor('example-tool', ID, await compare(at)));
  await add(4);
  assert.deepEqual(await cards(), [], 'one more of three is a third, and not more');
  await add(5);
  const [card, ...more] = await cards();
  assert.deepEqual([more, card.about, card.blocks, card.proof], [[], 'growth', [], [`Packages: 3 in the first plan, 5 now (new: ${P(4)}, ${P(5)})`]]);
  assert.match(card.question, /grew by 67 % against its first plan/);
  assert.equal((await cards())[0].id, card.id, 'the same card');
  const kinds = async () => (await p.see()).packages.filter(x => x.kind === 'new').length;
  assert.equal(await kinds(), 5, 'the card alone holds nothing');
  await p.answer(card.id, 'stop');
  assert.equal(await kinds(), 0);
  assert.match((await p.see()).packages[0].why.join(), /you said to stop here/);
});

test('T4-39 the loop compares after each merge and each correction of the plan, and shows the card', async t => {
  const work = [{ files: { 'src/export/x.txt': 'x\n' }, message: 'Work\n\nDeviation: this needs a step more' }, ...['one', 'two', 'three'].map(n => ({ files: { [`src/export/${n}.txt`]: `${n}\n` } }))];
  const p = await objectiveRun(t, { work });
  p.be({ plan: [{ answer: p.proposal(list => { list[0].needs = [P(3)]; list.unshift(pack(P(3))); }) }] });
  const r = p.ok(await p.loop()), [card] = (await p.cards()).open;
  assert.deepEqual([r.data.integrated.length, r.data.cards, card.about], [3, [card.id], 'growth']);
  const { stands } = await p.see(), last = scope.last(stands.get(ID).entries);
  // Four sessions wrote a file of one line each. Two of them belong to package 1, because what it had before the correction stays, and one to the new package.
  assert.deepEqual([last.commit, last.packages.now, last.lines], [p.head(), 3, { first: 3, now: 4 }]);
  assert.ok(p.asked.some(l => l.startsWith('Growth against the first plan: 50 %')), p.asked.join('\n'));
  assert.ok(!r.warnings.some(w => w.code === 'SCOPE_UNKNOWN'), JSON.stringify(r.warnings));
});
