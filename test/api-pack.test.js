'use strict';
// The API pack as a project uses it: named for its components and run by `wz check --final` with the real engines, where WZ_BASE comes from wz.
const test = require('node:test'), assert = require('assert');
const fs = require('fs'), path = require('path');
const { git } = require('./helpers.js');
const { claimed } = require('./claimed-project.js');
const { component } = require('./pack-project.js');
const { real } = require('./real-engines.js');
const { sample, plant } = require('./sample-app/faults.js');

const PLANTED = { sound: 'field-added', breaks: 'field-removed', differs: 'service-differs' };

test('the API pack through wz check: a break fails and raises the class, a service that differs fails, an addition passes', { skip: real.skip }, async t => {
  const p = await claimed(t, [], {
    change(profile, folder) {
      profile.components = [...Object.keys(PLANTED), 'silent'].map(id => component(id, { packs: ['api'] })); profile.classes = { careful: [], protected: [] };
      for (const c of profile.components) sample(path.join(folder, c.id));
      const file = path.join(folder, 'silent', 'api.json'), { service, ...rest } = JSON.parse(fs.readFileSync(file, 'utf8'));
      fs.writeFileSync(file, JSON.stringify(rest));
    },
    files: { 'silent/news.txt': 'new\n' },
  });
  for (const id of ['api-changes', 'api-service']) real.install(p.home, id);
  const reasons = r => r.data.class.reasons.filter(x => x.rule.startsWith('pack')).map(x => `${x.class}: ${x.rule}`);
  plant(path.join(p.cwd, 'sound'), [PLANTED.sound]); plant(path.join(p.cwd, 'differs'), [PLANTED.differs]);
  p.commit({});
  assert.deepEqual(reasons(await p.status()), [], 'an addition breaks nobody');
  plant(path.join(p.cwd, 'breaks'), [PLANTED.breaks]);
  p.commit({});
  const done = await p.final(), of = (check, id) => done.data.results.find(r => r.check === `api.${check}.${id}`), said = r => fs.readFileSync(r.log, 'utf8');
  assert.deepEqual(reasons(done), ['protected: pack api: breaks the reading list of the school: GET /api/books, GET /api/books/{id}']);
  for (const [check, id, result] of [['description', 'sound', 'passed'], ['service', 'sound', 'passed'], ['description', 'breaks', 'failed'], ['service', 'breaks', 'passed'], ['description', 'differs', 'passed'], ['service', 'differs', 'failed'], ['description', 'silent', 'passed']]) assert.equal(of(check, id).result, result, `${check}, ${id}: ${of(check, id).message}\n${said(of(check, id))}`);
  assert.deepEqual([of('service', 'silent').result, of('service', 'silent').reason], ['not_run', 'missing_need: api/service/silent'], of('service', 'silent').message);
  assert.equal(git(p.cwd, 'status', '--porcelain'), '', 'nothing is left in the project');
});
