'use strict';
// R3-12: `spec` ends in a contract, or for one change of what is there in one package file, always with `approved: false`, whether the owner
// answered questions or nobody was there. The drafts were written by real sessions in the comparisons of the skill (docs/adr/0029);
// test/skills/spec/trials/drafts/ holds them unchanged.
// `wz next` is not built yet. It will offer what `approvals` calls approved, the same answer that `wz objective --status` shows.
const test = require('node:test'), assert = require('assert');
const fs = require('fs'), path = require('path');
const { readChange } = require('../core/behaviour.js');
const { contractFile, parseContract } = require('../core/objectives.js');
const { parse } = require('../core/packages.js');
const { objectiveProject, json } = require('./objective-project.js');
const { BRIEFS, NOW, TALKS } = require('./skills/spec/make.js');

const place = path.join(__dirname, 'skills', 'spec', 'trials', 'drafts'), IDS = [...Object.keys(BRIEFS), 'guests', ...Object.keys(TALKS)];
const read = (id, file) => fs.readFileSync(path.join(place, id, file), 'utf8').replaceAll('\r\n', '\n');
const isContract = id => id in BRIEFS || Boolean(TALKS[id]?.contract), fileOf = id => isContract(id) ? contractFile(id) : `.wizzed/packages/${id}.json`;

for (const id of IDS) test(`T3-12 the draft of a real session passes the schema and says no yes: ${id}`, () => {
  const draft = (isContract(id) ? parseContract : parse)(read(id, 'draft.json'), fileOf(id), id);
  assert.equal(draft.approved, false);
  const change = readChange(read(id, 'change.md'), `docs/changes/${id}.md`);
  assert.deepEqual(change.faults, []);
  assert.ok(change.areas.size);
});

test('T3-12 no draft counts as approved, not even on the target branch, until the owner says yes', async t => {
  const p = await objectiveProject(t), files = Object.fromEntries(IDS.flatMap(id => [[fileOf(id), read(id, 'draft.json')], [`docs/changes/${id}.md`, read(id, 'change.md')]]));
  p.commit({ ...NOW, ...files });
  const before = await p.status();
  for (const id of IDS) assert.match(String((isContract(id) ? before.objective : before.package)[id]), /"approved" is not true/, id);

  // The same drafts with a yes do count: so the answer above comes from the missing yes, and not from another fault.
  const yes = p.commit(Object.fromEntries(IDS.map(id => { const d = JSON.parse(files[fileOf(id)]); d.approved = true; for (const a of d.assumptions ?? []) if (a.status === 'open') a.status = 'confirmed'; return [fileOf(id), json(d)]; })));
  for (const id of IDS.filter(isContract)) p.decide(yes, { details: { objective: id } });
  const after = await p.status();
  for (const id of IDS) assert.equal((isContract(id) ? after.objective : after.package)[id], true, id);
});
