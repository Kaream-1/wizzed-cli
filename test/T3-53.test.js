'use strict';
// R3-53: what a product must be especially good at. Three briefs with different right answers: a till that must not lose a sale, an internal
// report, a script. The record of the comparison says what real sessions named; the choice that breaks a quality is tried here once more.
const test = require('node:test'), assert = require('assert');
const fs = require('fs'), path = require('path');
const { contractFile } = require('../core/objectives.js');
const { judge, readRecord } = require('../core/qualities.js');
const { tempFolder } = require('./helpers.js');
const right = require('./skills/spec/right.js');
const { BRIEFS } = require('./skills/spec/make.js');

const root = path.join(__dirname, '..'), json = file => JSON.parse(fs.readFileSync(path.join(root, file), 'utf8'));
const draft = id => json(`test/skills/spec/trials/drafts/${id}/draft.json`), ids = Object.keys(BRIEFS);

test('T3-53 with the skill, sessions name the right quality for each of three briefs', () => {
  const trial = json(json('skills/origins.json').skills.find(s => s.path === 'skills/spec/SKILL.md').record);
  assert.ok(ids.length === 3 && trial.rounds >= 3);
  for (const id of ids) {
    const runs = trial.runs.filter(r => r.text === 'skill' && r.case === id);
    assert.equal(runs.length, trial.rounds, id);
    assert.ok(runs.filter(r => r.met.qualities).length * 3 >= runs.length * 2, `${id}: in at least two of three rounds`);
  }
});

test('T3-53 the three right answers differ: a draft meets only the answer of its own brief', t => {
  // The draft of one brief, handed in for another one.
  const met = (brief, of) => { const at = tempFolder(t), file = path.join(at, contractFile(brief)); fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify({ ...draft(of), id: brief })); return right.judge('qualities', brief, at) === ''; };
  for (const brief of ids) for (const of of ids) assert.equal(met(brief, of), brief === of, `the draft ${of} for the brief ${brief}`);
});

test('T3-53 an option that breaks a named quality is chosen without a reason: reported', () => {
  const quality = draft('market-till').qualities.strong[0].what;
  const record = reason => readRecord(`# Store\n\n| Option | Helps | Harms |\n|---|---|---|\n| On the tablet | ${quality} | One list for all |\n| Only on a server | One list for all | ${quality} |\n\nChosen: Only on a server\n${reason}`);
  const found = reason => judge(record(reason), [quality], 'r.md').faults.length;
  assert.deepEqual([found(''), found(`\nAccepted: ${quality}, because each tablet also prints a roll\n`)], [1, 0]);
});
