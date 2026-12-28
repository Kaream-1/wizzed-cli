'use strict';
// R3-47: a milestone needs each kind of documentation in the components that it changes, and every journey names where it is explained.
const { test } = require('node:test'), assert = require('assert');
const { milestoneProject, ID } = require('./milestone-project.js');
const { kinds } = require('../schema/defaults.json').documentation;

const ALL = Object.keys(kinds), [LACKS, LEFT, ...REST] = ALL;
const journey = (id, explainedIn) => ({ id, title: `Journey ${id}`, user: 'clerk', start: 'new', goal: 'done', steps: [], parts: ['app'], covers: [`${ID}/a1`], check: null, ...(explainedIn && { explainedIn }), safeLive: false });
const journeys = (...list) => JSON.stringify({ schemaVersion: 1, users: [{ id: 'clerk', who: 'Works in the office', wants: 'The report' }], journeys: list, gaps: [] });

test('T3-47 a missing kind in a changed component, the same in an untouched one, a kind left out, a journey without its place', async t => {
  const p = await milestoneProject(t, {
    documents: true, agreed: c => { c.mandate.paths.push('docs/**', 'journeys.json'); }, files: { 'README.md': '# Tool\n\n## Export\n\nHow to.\n', 'notes/a.txt': 'x\n', 'journeys.json': journeys(journey('j-1', 'README.md#export'), journey('j-2'), journey('j-3', 'README.md#gone')) },
    profile: x => {
      x.components = [{ ...x.components[0], id: 'app', path: 'src', documentsLeftOut: [{ kind: LEFT, reason: 'Nobody runs it' }] }, { ...x.components[0], id: 'notes', path: 'notes', documentsLeftOut: REST.map(kind => ({ kind, reason: 'Text only' })) }];
      x.documents = [{ kinds: REST, components: ['app'], paths: ['README.md'] }, { kinds: [LACKS], components: ['app'], paths: ['docs/lacks/**'] }];
    },
  });
  await p.integrated(1, { 'src/export/one.txt': 'one\n' });
  const r = await p.look(), { documents } = r.record;
  assert.equal(r.offered, false);
  assert.deepEqual(documents.missing, [{ component: 'app', kind: LACKS }], 'missing in what it changed');
  assert.deepEqual(documents.untouched, [{ component: 'notes', kind: LACKS }, { component: 'notes', kind: LEFT }], 'missing in what it did not change');
  assert.deepEqual(documents.leftOut.filter(g => g.component === 'app'), [{ component: 'app', kind: LEFT, reason: 'Nobody runs it' }]);
  assert.deepEqual(r.problems.map(x => [x.kind, x.id]), [['document', `app/${LACKS}`], ['journey', 'j-2'], ['journey', 'j-3']]);
  assert.match(r.problems[2].message, /"gone", which is not in README\.md/);
  const [fix] = p.planNow().milestones[0].packages;
  assert.equal(fix.id, r.package);
  assert.deepEqual(fix.acceptance.map(a => a.proof), ['check:unit', 'check:unit', 'check:unit'], 'only what a check proves can ever be finished');
  assert.ok(fix.touches.includes('docs/lacks/**'), 'its package may write the page that is missing');
});
