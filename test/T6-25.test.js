'use strict';
// R6-25: the owner chooses a level of OWASP ASVS, and each requirement is proven, not applicable with a reason, or open.
const test = require('node:test'), assert = require('assert');
const fs = require('fs'), path = require('path');
const { tempFolder } = require('./helpers.js');
const { stand } = require('../packs/security/level.js');
const { ALL, parse, read } = require('../packs/security/settings.js');

const v = n => `v5.0.0-${n}`, LEVEL_1 = [...ALL].filter(([, l]) => l === 1).map(([id]) => id);
// Ten requirements with a known state: four proven, three not applicable, three open.
const TEN = [...LEVEL_1.slice(0, 4).map(id => ({ id, state: 'proven', proof: 'test/a.test.js' })), ...LEVEL_1.slice(4, 7).map(id => ({ id, state: 'not-applicable', reason: 'There is no upload' })), ...LEVEL_1.slice(7, 9).map(id => ({ id, state: 'open' })), { id: LEVEL_1[9], state: 'open', reason: 'Waits for the new sign-in' }];
const project = t => { const folder = tempFolder(t); fs.mkdirSync(path.join(folder, 'test')); fs.writeFileSync(path.join(folder, 'test', 'a.test.js'), ''); return folder; };
const faults = more => parse(JSON.stringify({ schemaVersion: 1, ...more })).faults.join('\n');

test('T6-25 ten requirements with a known state are counted as they are, and the rest is open', t => {
  const { settings, faults: wrong } = parse(JSON.stringify({ schemaVersion: 1, level: 1, requirements: TEN })), r = stand(project(t), settings, ['sign-in']);
  assert.deepEqual([wrong, r.faults], [[], []]);
  assert.equal(r.last, 'ASVS 5.0.0, level 1: 4 of 70 proven, 3 not applicable, 63 open');
  assert.equal(r.notes[0], `open: ${LEVEL_1.slice(7, 10).join(', ')}`); assert.match(r.notes[1], /^nobody has answered yet: .* and 40 more$/);
});

test('T6-25 a level holds the ones below it, and a requirement above the level is named and not counted', t => {
  const folder = project(t), of = level => stand(folder, { level, requirements: [{ id: [...ALL].find(([, l]) => l === 3)[0], state: 'proven', proof: 'test/a.test.js' }] }, []);
  assert.deepEqual([1, 2, 3].map(l => /of (\d+) proven/.exec(of(l).last)[1]), ['70', '253', '345']);
  assert.match(of(1).notes.at(-1), /above the chosen level/); assert.match(of(3).last, /: 1 of/);
});

test('T6-25 a proof that is not there, a number that does not exist and a state without its reason are faults', t => {
  const folder = project(t), id = LEVEL_1[0];
  assert.deepEqual(stand(folder, { level: 1, requirements: [{ id, state: 'proven', proof: 'test/gone.js' }] }, []).faults, [`${id} is called proven by test/gone.js, and there is no such file`]);
  for (const [says, more] of [[/"v5\.0\.0-99\.1\.1" is no requirement/, { level: 1, requirements: [{ id: v('99.1.1'), state: 'open' }] }], [/"v4\.0\.3-1\.2\.1" is no requirement/, { level: 1, requirements: [{ id: 'v4.0.3-1.2.1', state: 'open' }] }], [/is there twice/, { level: 1, requirements: [{ id, state: 'open' }, { id, state: 'open' }] }],
    [/no level/, { requirements: [{ id, state: 'open' }] }], [/level must be/, { level: 4 }], ...[{ id, state: 'proven' }, { id, state: 'not-applicable' }, { id, state: 'proven', proof: '../x' }, { id, state: 'done' }, { id, state: 'open', proof: 'x' }].map(r => [/requirements must be/, { level: 1, requirements: [r] }])]) assert.match(faults(more), says, JSON.stringify(more));
  assert.deepEqual(read(folder), { settings: null, faults: [] });
});
