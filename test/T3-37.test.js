'use strict';
// R3-37: at a milestone all journeys of the whole product run. The parts pass their own checks, and the faults lie between them.
const { describe, test } = require('node:test'), assert = require('assert');
const fs = require('fs'), path = require('path');
const { execFile } = require('child_process');
const { tempFolder } = require('./helpers.js');
const { files, BETWEEN, JOURNEYS } = require('./sample-hours.js');
const { sampleProject, list, ID } = require('./sample-hours-project.js');

const run = (cwd, ...words) => new Promise(done => execFile(process.execPath, words, { cwd, windowsHide: true }, e => done(!e)));
const WALKS = JOURNEYS.journeys.map(j => j.id);

describe('T3-37', { concurrency: 3 }, () => {
  const sees = (title, faults, expected) => test(`T3-37 ${title}`, async t => {
    const at = tempFolder(t);
    for (const [f, text] of Object.entries(files(...faults))) { fs.mkdirSync(path.dirname(path.join(at, f)), { recursive: true }); fs.writeFileSync(path.join(at, f), text); }
    const [parts, ...walks] = await Promise.all([run(at, 'parts.js'), ...WALKS.map(w => run(at, 'journeys/walk.js', w))]);
    assert.ok(parts, 'the parts pass their own checks');
    assert.deepEqual(WALKS.filter((w, i) => !walks[i]), expected);
  });
  sees('without a fault every journey reaches its goal', [], []);
  for (const [name, [file, was, is, broken]] of Object.entries(BETWEEN)) sees(`${name}: only the journeys see it`, [[file, was, is]], broken);

  test('T3-37 a journey that the milestone breaks becomes a package. After the repair it is offered, and what did not run stands first on the page', async t => {
    const p = await sampleProject(t), [file, was, is] = BETWEEN['an old journey broken by the new milestone'];
    // The final check of the package says nothing about it: between packages the product may be unfinished.
    await p.integrated(1, { 'src/export/one.txt': 'one\n', [file]: files([file, was, is])[file] });
    const r = await p.look(), given = x => x.record.journeys.map(j => [j.id, j.result]);
    assert.deepEqual([r.offered, r.problems.map(x => [x.kind, x.id])], [false, [['check', 'walk-worker']]]);
    assert.match(r.problems[0].message, /^The journey "A worker enters a day" \("walk-worker"\)/);
    assert.deepEqual(given(r), [['worker', 'failed'], ['office', 'passed'], ['download', 'passed']], 'all of them run, also those that nothing changed');
    assert.deepEqual([r.package, p.asked.length], [`${ID}-m1-fix-1`, 0], 'no session is asked as long as a check fails');
    assert.equal(p.planNow().milestones[0].packages[0].acceptance[0].proof, 'check:walk-worker');

    const more = list(l => { l.journeys.push({ ...l.journeys[1], id: 'year', title: 'The office sees the year', covers: [], check: null, replaced: undefined }); });
    await p.integrated(2, { 'src/export/two.txt': 'two\n', [file]: files()[file], 'journeys.json': more }, { name: r.package });
    const again = await p.look();
    assert.ok(again.offered, JSON.stringify(again.problems));
    assert.deepEqual(given(again), [['year', 'not_run'], ['worker', 'passed'], ['office', 'passed'], ['download', 'passed']]);
    assert.deepEqual(again.record.uncovered, []);
    const page = p.ok(await p.wz(null, 'objective', '--page', ID));
    assert.match(page.data.warnings[0].text, /Nobody ran the journey "The office sees the year": no check runs it yet/);
    assert.match(page.text, /User journeys: 3 of 4 passed/); assert.match(page.text, /With a test version of: the mail service/);
  });
});
