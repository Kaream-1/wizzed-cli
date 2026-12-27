'use strict';
// R1-04: a profile is checked against its schema; an error names the field and the reason.
const test = require('node:test'), assert = require('assert');
const profile = require('../core/profile.js');
const sample = require('./sample-profile.js');

const messages = change => {
  const p = sample(); change(p);
  try { profile.parse(JSON.stringify(p)); return []; } catch (e) {
    if (e.exitCode !== 2) throw e;
    return e.errors.map(x => x.message);
  }
};

test('T1-04 the sample is valid', () => assert.deepEqual(messages(() => {}), []));

const broken = [
  ['a missing field', p => { delete p.targetBranch; }, 'wizzed.json: targetBranch: is missing'],
  ['a field with a spelling mistake', p => { p.classes.protectd = ['a/**']; }, 'wizzed.json: classes.protectd: unknown field: spelling mistake, or update wz'],
  ['a wrong type', p => { p.priority = '50'; }, 'wizzed.json: priority: must be integer, not string'],
  ['a value that is not on the list', p => { p.facts.money = 'maybe'; }, 'wizzed.json: facts.money: must be one of "yes", "no", "unknown", not "maybe"'],
  ['a name that Git or Windows would refuse', p => { p.project = 'My Tool'; }, /^wizzed\.json: project: "My Tool" is not a valid name \(/],
  ['a number that is too large', p => { p.priority = 101; }, 'wizzed.json: priority: must be at most 100, not 101'],
  ['an empty command', p => { p.checks[0].run = []; }, 'wizzed.json: checks[0].run: needs at least 1 entry'],
  ['a path pattern that can never match', p => { p.checks[0].when = ['src\\**']; }, /^wizzed\.json: checks\[0\]\.when\[0\]: "src\\\\\*\*" is not a valid pathPattern \(/],
  ['an exception without a reason', p => { p.components[1].checksLeftOut[0].reason = ' '; }, /^wizzed\.json: components\[1\]\.checksLeftOut\[0\]\.reason: " " is not a valid text \(/],
  ['two checks with one ID', p => { p.checks.push({ ...p.checks[0] }); }, 'wizzed.json: checks[1].id: "unit" is already used'],
  ['a check that needs something undeclared', p => { p.checks[0].needs = ['database']; }, 'wizzed.json: checks[0].needs[0]: "database" is not declared under needs'],
  ['a pattern for a need that cannot be read', p => { p.needs.node.match = '(v24'; }, /^wizzed\.json: needs\.node\.match: is not a valid pattern: /],
  ['paths for a fact that is not there', p => { p.factPaths.moneyy = ['pay/**']; }, 'wizzed.json: factPaths.moneyy: is not declared under facts'],
  ['a document for a component that is not there', p => { p.documents[0].components = ['ap']; }, 'wizzed.json: documents[0].components[0]: "ap" is not declared under components'],
];
for (const [name, change, expected] of broken) {
  test(`T1-04 ${name}`, () => {
    const found = messages(change);
    assert.equal(found.length, 1, found.join('\n'));
    if (typeof expected === 'string') assert.equal(found[0], expected); else assert.match(found[0], expected);
  });
}

test('T1-04 several faults are all named at once', () => {
  assert.equal(messages(p => { delete p.project; p.priority = -1; p.x = 1; }).length, 3);
});

test('T1-04 a newer version, broken JSON and a file with a byte order mark', () => {
  const fault = text => { try { profile.parse(text); } catch (e) { return [e.exitCode, e.code, e.message, e.errors[0].hint]; } };
  assert.deepEqual(fault('{"schemaVersion":2,"somethingNew":true}'), [2, 'UNKNOWN_VERSION', 'wizzed.json: schemaVersion 2 is not known, only 1', 'update wz']);
  assert.deepEqual(fault('{"schemaVersion":1,').slice(0, 2), [2, 'INVALID_FILE']);
  assert.match(fault('[]')[2], /^wizzed\.json: must be object, not array$/);
  assert.equal(fault('\uFEFF' + JSON.stringify(sample())), undefined);
});
