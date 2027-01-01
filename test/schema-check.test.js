'use strict';
// Spec 01, section 4.6: the fixed part of JSON Schema. A schema that uses anything else fails the build.
const test = require('node:test'), assert = require('assert');
const fs = require('fs'), path = require('path');
const { root } = require('./helpers.js');
const { check, faults, load } = require('../core/schema-check.js');

const cases = [
  [{ type: 'object' }, {}, []], [{ type: 'object' }, []], [{ type: 'object' }, null],
  [{ type: ['string', 'null'] }, null, []], [{ type: ['string', 'null'] }, 1],
  [{ type: 'integer' }, 2, []], [{ type: 'integer' }, 2.5], [{ type: 'number' }, 2.5, []], [{ type: 'boolean' }, 'true'],
  [{ required: ['a'] }, { a: 1 }, []], [{ required: ['toString'] }, {}],
  [{ properties: { a: { type: 'string' } } }, { a: 1 }], [{ properties: { a: { type: 'string' } } }, { b: 1 }, []],
  [{ properties: { a: {} }, additionalProperties: false }, { constructor: 1 }],
  [{ properties: {}, additionalProperties: false }, JSON.parse('{"__proto__":1}')],
  [{ additionalProperties: { type: 'integer' } }, { x: 1, y: 2 }, []], [{ additionalProperties: { type: 'integer' } }, { x: '1' }],
  [{ items: { type: 'integer' } }, [1, 2], []], [{ items: { type: 'integer' } }, [1, 'x']],
  [{ enum: ['a', 'b'] }, 'b', []], [{ enum: ['a', 'b'] }, 'c'], [{ const: 1 }, 1, []], [{ const: 1 }, '1'],
  [{ pattern: '^a+$' }, 'aa', []], [{ pattern: '^a+$' }, 'ab'], [{ pattern: '^a$' }, 'a\n'], [{ pattern: '^a+$' }, 5, []],
  [{ minimum: 1, maximum: 3 }, 1, []], [{ minimum: 1, maximum: 3 }, 0], [{ minimum: 1, maximum: 3 }, 4],
  [{ minItems: 1 }, [1], []], [{ minItems: 1 }, []],
  [{ uniqueItems: true }, [{ a: 1, b: 2 }, { a: 2 }], []], [{ uniqueItems: true }, [{ a: 1, b: 2 }, { b: 2, a: 1 }]],
  [{ $ref: '#/$defs/n', $defs: { n: { type: 'integer' } } }, 1, []], [{ $ref: '#/$defs/n', $defs: { n: { type: 'integer' } } }, 'x'],
];
test('schema check: each keyword accepts and refuses', () => {
  for (const [schema, value, none] of cases) {
    assert.deepEqual(faults(schema), []);
    assert.equal(check(schema, value).length, none ? 0 : 1, JSON.stringify([schema, value]));
  }
});

test('schema check: the place of a fault is named', () => {
  const schema = { properties: { list: { items: { properties: { n: { type: 'integer' } } } } } };
  assert.equal(check(schema, { list: [{ n: 1 }, { n: 'x' }] })[0].path, 'list[1].n');
});

test('schema check: a schema with anything else is refused', () => {
  for (const bad of [{ minLength: 1 }, { oneOf: [] }, { format: 'date' }, { title: 'x' }, { properties: { a: { maxItems: 1 } } },
    { items: { anyOf: [] } }, { additionalProperties: { not: {} } }, { $defs: { a: { if: {} } } }, { $ref: 'other.json' },
    { $ref: '#/$defs/gone' }, { type: 'text' }, { pattern: '(' }]) {
    assert.equal(faults(bad).length, 1, JSON.stringify(bad));
  }
});

const names = fs.readdirSync(path.join(root, 'schema')).filter(f => f.endsWith('.schema.json')).map(f => f.replace('.schema.json', ''));

test('schema check: our schemas use only this part, and none ignores an unknown field', () => {
  assert.ok(names.length >= 5);
  const definitions = {};
  for (const name of names) {
    const schema = load(name);
    assert.deepEqual(faults(schema), [], name);
    JSON.stringify(schema, (key, s) => {
      if (s?.type === 'object') assert.ok('additionalProperties' in s, `${name}: ${key} would ignore an unknown field`);
      return s;
    });
    // Only local references exist, so a shared definition is written several times. It must stay the same.
    for (const [d, s] of Object.entries(schema.$defs ?? {})) assert.deepEqual(s, definitions[d] ??= s, `${name}: ${d}`);
  }
});

// The fields of the first example in a section of the specification, so that text and schema cannot drift apart.
function example(section) {
  const text = fs.readFileSync(path.join(root, 'docs', 'reference', 'format-examples.md'), 'utf8');
  return JSON.parse(text.split(`\n### ${section} `)[1].match(/```json\n([\s\S]*?)```/)[1]);
}
test('schema check: the schemas have the fields of the specification', () => {
  for (const [section, name] of [['4.1', 'envelope'], ['5.1', 'profile'], ['5.2', 'package'], ['5.4', 'claim'], ['5.5', 'evidence'], ['5.7', 'intake'], ['5.12', 'journal']]) {
    const { required, properties } = load(name), fields = Object.keys(example(section)).sort();
    assert.deepEqual([...required].sort(), fields, name);
    const optional = { evidence: ['dataAt', 'fingerprint', 'knownEnded', 'knownFindings', 'parts', 'pictures', 'ranIn', 'repeated'], claim: ['process', 'renewedAt'], journal: ['process'] }[name] ?? [];
    if (name !== 'profile') assert.deepEqual(Object.keys(properties).sort(), [...fields, ...optional].sort(), name);
  }
  const optional = Object.keys(load('profile').properties).filter(f => !load('profile').required.includes(f));
  assert.deepEqual(optional.sort(), ['addresses', 'behaviour', 'documents', 'entryPoints', 'impact', 'journeys', 'prepare', 'productPlan', 'workplace']);
  assert.deepEqual(Object.keys(load('profile').properties.productPlan.properties).sort(), [...Object.keys(example('3.12').productPlan), 'old'].sort());
});

test('schema check: a pack and a finding have the fields of the specification', () => {
  const keys = o => Object.keys(o).sort(), pack = load('pack'), finding = load('finding'), packed = example('Pack,'), found = example('Finding,');
  for (const [schema, shown, more] of [
    [pack, packed, ['evidenceKinds']], [pack.properties.versions, packed.versions], [pack.properties.sources.items, packed.sources[0]], [pack.properties.riskRules.items, packed.riskRules[0], ['asks', 'engines']], [pack.properties.proof.items, packed.proof[0]],
    [finding, found], [finding.properties.evidence.items, found.evidence[0]], [finding.properties.target, found.target],
  ]) {
    assert.deepEqual([...schema.required].sort(), keys(shown));
    assert.deepEqual(keys(schema.properties), [...keys(shown), ...more ?? []].sort());
  }
});

test('schema check: the known findings have the fields of the specification', () => {
  const keys = o => Object.keys(o).sort(), list = load('known-findings'), shown = example('3.5'), item = list.properties.entries.items;
  assert.deepEqual([keys(list.properties), [...list.required].sort()], [keys(shown), keys(shown)]);
  assert.deepEqual([[...item.required].sort(), keys(item.properties)], [keys(shown.entries[0]), [...keys(shown.entries[0]), 'claim', 'entry', 'falseAlarm'].sort()]);
});

test('schema check: the formats of the objective layer have the fields of the specification', () => {
  const keys = o => Object.keys(o).sort();
  // At each place: the fields of the example, those of them that may be missing, and those that only the text names.
  const compare = (name, schema, shown, optional = [], more = []) => {
    assert.deepEqual(keys(schema.properties), [...keys(shown), ...more].sort(), name);
    assert.deepEqual([...schema.required].sort(), keys(shown).filter(k => !optional.includes(k)), name);
  };
  const contract = load('contract'), agreed = example('3.1'), { acceptance, assumptions, mandate } = contract.properties;
  compare('contract', contract, agreed, ['phase'], ['commission', 'qualities']);
  compare('contract: acceptance', acceptance.items, agreed.acceptance[0], ['requirements']);
  compare('contract: assumptions', assumptions.items, agreed.assumptions[0], [], ['id', 'reason', 'ifWrong', 'howToChange', 'canUndo', 'dependsOnIt', 'source']);
  compare('contract: mandate', mandate, agreed.mandate, [], ['places', 'protectedPaths']);
  compare('contract: budget', mandate.properties.budget, agreed.mandate.budget);

  const plan = load('plan'), planned = example('3.2'), milestone = plan.properties.milestones.items, inPlan = milestone.properties.packages.items;
  compare('plan', plan, planned);
  compare('plan: milestone', milestone, planned.milestones[0]);
  compare('plan: package', inPlan, planned.milestones[0].packages[0], [], ['interfaces']);
  compare('plan: change', plan.properties.changes.items, planned.changes[0]);
  // A package of a plan has the fields of the package file, apart from those that the mandate decides.
  const alone = keys(load('package').properties).filter(k => !['schemaVersion', 'approved', 'unattended'].includes(k));
  assert.deepEqual(keys(inPlan.properties), ['class', 'interfaces', ...alone].sort());

  compare('decision', load('decision'), example('3.3'));
});

test('schema check: package file and evidence record', () => {
  const pack = { ...example('5.2'), exclusions: ['none'], goal: 'Export' };
  pack.acceptance[0].statement = 'A file appears';
  assert.deepEqual(check(load('package'), pack), []);
  for (const change of [{ acceptance: [] }, { id: 'milestone' }, { id: 'obj' }, { id: 'a..b' }, { id: 'a.lock' }, { id: 'A' }, { id: 'x'.repeat(65) },
    { acceptance: [{ id: 'a1', statement: 'x', proof: 'check:' }] }, { acceptance: [{ id: 'a1', statement: 'x', proof: 'trust me' }] }, { priority: 101 }]) {
    assert.equal(check(load('package'), { ...pack, ...change }).length, 1, JSON.stringify(change));
  }
  for (const id of ['a', 'p-012', 'x'.repeat(64), 'milestone-2']) assert.deepEqual(check(load('package'), { ...pack, id }), [], id);

  const sha = 'a'.repeat(40);
  const record = { ...example('5.5'), project: 'p', package: 'p-1', commit: sha, profileCommit: sha, claimId: 'b'.repeat(32), logSha256: 'c'.repeat(64),
    where: { device: 'd', os: 'o', ci: false }, agent: 'x', model: null };
  assert.deepEqual(check(load('evidence'), record), []);
  for (const change of [{ result: 'skipped' }, { reason: 'no idea' }, { commit: 'main' }, { log: 'text' }]) {
    assert.equal(check(load('evidence'), { ...record, ...change }).length, 1, JSON.stringify(change));
  }
});
