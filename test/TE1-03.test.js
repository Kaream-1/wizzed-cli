'use strict';
// E1-03: the gate knows nothing about who started the work.
const test = require('node:test'), assert = require('assert');
const fs = require('fs'), path = require('path');
const { tempFolder, startWz } = require('./helpers.js');
const { makeProject } = require('./sample-project.js');

test('TE1-03 a person, a script and an agent get the same result', async t => {
  const check = (id, js) => ({ id, purpose: 'behaves', run: [process.execPath, '-e', js], cwd: '.', when: ['**'], needs: [], stage: 'fast', timeoutSeconds: 60 });
  const cwd = makeProject(tempFolder(t), p => {
    p.checks = [check('good', ''), check('bad', 'process.exit(2)'), check('who', 'process.exit(process.env.WZ_AGENT || process.env.WZ_SESSION ? 1 : 0)')];
  });
  fs.writeFileSync(path.join(cwd, 'new.txt'), 'new');
  const starters = { person: {}, script: { CI: 'true' }, agent: { WZ_AGENT: 'some agent', WZ_SESSION: 'session 7' } };
  const answers = await Promise.all(Object.values(starters).map(async env => {
    const r = await startWz(['check', '--json'], { cwd, home: tempFolder(t), env }), value = JSON.parse(r.stdout);
    for (const x of value.data.results) { delete x.durationMs; delete x.log; }
    for (const e of value.errors) delete e.hint;
    return { exitCode: r.exitCode, value };
  }));
  assert.deepEqual(answers[0].value.data.results.map(x => [x.check, x.result]), [['good', 'passed'], ['bad', 'failed'], ['who', 'passed']]);
  assert.deepEqual(answers[1], answers[0]);
  assert.deepEqual(answers[2], answers[0]);
});
