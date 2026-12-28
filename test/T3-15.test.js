'use strict';
// R3-15: `wz profile --gaps` names components without a pack, packs outside their range of versions, and missing tools.
const test = require('node:test'), assert = require('assert');
const { tempFolder, wz } = require('./helpers.js');
const { makeProject } = require('./sample-project.js');
const { pack, practice, prints, write, component } = require('./pack-project.js');

const NONE = { probe: ['no-such-program'], match: '' };
const versions = says => ({ ...pack('x').versions, probe: prints(says) });
function gaps(t, components, list, needs = {}) {
  const home = tempFolder(t), cwd = makeProject(tempFolder(t), (p, folder) => { p.components = components; p.needs = needs; p.checks = []; delete p.impact; delete p.documents; delete p.entryPoints; for (const [value, more] of list) write(folder, value, more); });
  const r = JSON.parse(wz(['profile', '--gaps', '--json'], { cwd, home }).stdout);
  return { ...r, gaps: r.data.gaps?.map(g => [g.code, g.component ?? g.pack]) };
}

test('T3-15 one project with each gap', t => {
  const r = gaps(t, [
    component('bare', { familiar: false }), component('only-practice', { familiar: false, packs: ['checks'] }), component('known'),
    component('good', { familiar: false, packs: ['fits'] }), component('old', { familiar: false, packs: ['outgrown'] }), component('mute', { packs: ['silent'] }),
    component('lost', { familiar: false, packs: ['nowhere'] }), component('tools', { packs: ['tooled'] }),
  ], [
    [practice('checks')], [pack('fits')], [pack('outgrown', { versions: versions('tool 4.0.1') })], [pack('silent', { versions: versions('what?') })],
    [pack('tooled', { needs: { saw: NONE }, engines: ['secrets'] })], [{ ...pack('broken'), level: 9 }],
  ], { gone: NONE });
  assert.deepEqual(r.gaps, [
    ['NO_PACK', 'bare'], ['NO_PACK', 'only-practice'], ['PACK_OUT_OF_RANGE', 'outgrown'], ['PACK_VERSION_UNKNOWN', 'silent'],
    ['PACK_MISSING', 'nowhere'], ['INVALID_FILE', 'broken'], ['NEED_ABSENT', null], ['NEED_ABSENT', 'tooled'], ['ENGINE_MISSING', 'tooled'],
  ]);
  assert.equal(r.exitCode, 4, 'something that is needed is not here');
  assert.deepEqual(Object.fromEntries(r.data.levels.components.map(c => [c.id, c.level])), { bare: 0, 'only-practice': 0, known: 1, good: 1, old: 0, mute: 0, lost: 0, tools: 1 });
  assert.deepEqual(r.data.levels.packs.map(p => [p.id, p.version]), [['checks', null], ['fits', '3.1.4'], ['outgrown', '4.0.1'], ['silent', null], ['tooled', '3.1.4']]);
});

test('T3-15 a need that asks about the component is probed for each one, and the runtime is never missing', t => {
  const says = { probe: ['wz:runtime', '-e', 'console.log(process.argv[1])', '{component}'], match: '^good$' };
  const r = gaps(t, [component('good', { packs: ['asks'] }), component('bad', { packs: ['asks'] }), component('other')], [[pack('asks', { needs: { own: says }, engines: ['runtime'] })]]);
  assert.deepEqual(r.gaps, [['NEED_ABSENT', 'asks']]);
  assert.match(r.errors[0].message, /^asks\/own\/bad: /);
});

test('T3-15 a project without a gap: nothing is named, and nothing changes in its profile', t => {
  const r = gaps(t, [component('good', { familiar: false, packs: ['fits'] })], [[pack('fits')]]);
  assert.deepEqual([r.exitCode, r.gaps], [0, []], JSON.stringify(r.errors));
  assert.deepEqual(r.data.profile.checks, []);
  assert.ok(!('packRules' in r.data.profile));
});
