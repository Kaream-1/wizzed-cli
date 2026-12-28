'use strict';
// The sample product of sample-hours.js in a project with an objective whose milestone can be looked at, for the tests of R3-37, R3-38 and R3-48.
const { milestoneProject, P, ID } = require('./milestone-project.js');
const { pack } = require('./objective-project.js');
const { node } = require('./claimed-project.js');
const { files, JOURNEYS } = require('./sample-hours.js');

const PARTS = ['web', 'api', 'export'], PLACES = ['src/export/**', ...PARTS.map(p => `${p}/**`), 'docs/**', 'journeys.json'];
// The list of journeys as text. The part "app" is only there for the checks of the packages.
const list = (change = () => {}) => { const l = structuredClone(JOURNEYS); l.gaps.push({ what: 'component:app', reason: 'Nobody sees it' }); change(l); return JSON.stringify(l); };

// `last`: the objective has only this milestone.
const sampleProject = (t, { last = false, extra = {} } = {}) => milestoneProject(t, {
  files: { ...files(), 'docs/behaviour/reports.md': '- It reports the hours of a month (stated)\n', 'journeys.json': list(), ...extra },
  agreed: c => { c.mandate.paths = [...PLACES, 'test/**']; },
  packages: [pack(P(1), { touches: PLACES, acceptance: ['a1', 'a2', ...(last ? ['a3'] : [])].map(id => ({ id, statement: 'works', proof: 'check:unit' })) })],
  planned: x => { if (last) { x.milestones[0].covers = ['a1', 'a2', 'a3']; x.milestones.length = 1; } },
  profile: x => {
    x.components = [{ ...x.components[0], id: 'app', path: 'src' }, ...PARTS.map(id => ({ ...x.components[0], id, path: id }))];
    x.documents = [{ kinds: ['start'], components: PARTS, paths: ['docs/start.md'] }, { kinds: ['use'], components: PARTS, paths: ['docs/use.md'] }];
    x.checks.push(node('parts', '', { run: [process.execPath, 'parts.js'], when: PARTS.map(p => `${p}/**`) }),
      ...JOURNEYS.journeys.map(j => node(`walk-${j.id}`, '', { run: [process.execPath, 'journeys/walk.js', j.id], when: ['**'], stage: 'journey' })));
    x.tests.paths = ['test/**', 'journeys/**', 'parts.js'];
  },
});

module.exports = { sampleProject, list, P, ID };
