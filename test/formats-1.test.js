'use strict';
// Version 1 of the formats is frozen (WP1.03, 25 December 2026): test/formats-1/ is its copy and does not change.
// A new optional field keeps version 1 (Spec 01, section 5). Everything else needs a new version and a migration.
const test = require('node:test'), assert = require('assert');
const fs = require('fs'), path = require('path');
const { isDeepStrictEqual } = require('util');
const { load } = require('../core/schema-check.js');

const folder = path.join(__dirname, 'formats-1'), isObject = x => typeof x === 'object' && x !== null && !Array.isArray(x);
const frozen = kind => JSON.parse(fs.readFileSync(path.join(folder, `${kind}.schema.json`), 'utf8'));

// The places where a schema refuses something that was valid, or gives it another meaning.
function broken(old, now, place = '#') {
  if (!isObject(old) || !isObject(now)) return isDeepStrictEqual(old, now) ? [] : [place];
  return [...new Set([...Object.keys(old), ...Object.keys(now)])].flatMap(key => {
    const at = `${place}/${key}`;
    if (key !== 'properties' && key !== '$defs') return key in old && key in now ? broken(old[key], now[key], at) : [at];
    const before = old[key] ?? {}, after = now[key] ?? {};
    // A name that is only in the new one is an optional field: a required one would also change "required".
    return Object.keys(before).flatMap(name => name in after ? broken(before[name], after[name], `${at}/${name}`) : [`${at}/${name}`]);
  });
}

for (const file of fs.readdirSync(folder)) {
  const kind = path.basename(file, '.schema.json');
  test(`formats: ${kind} is still version 1`, () => assert.deepEqual(broken(frozen(kind), load(kind)), []));
}

test('formats: only a new optional field is accepted', () => {
  const changed = change => { const s = frozen('profile'); change(s); return broken(frozen('profile'), s); };
  assert.deepEqual(changed(s => { s.properties.workplace = { type: 'string' }; s.$defs.trait = { type: 'string' }; }), []);
  assert.deepEqual(changed(s => { s.required.push('workplace'); s.properties.workplace = { type: 'string' }; }), ['#/required']);
  assert.deepEqual(changed(s => { delete s.properties.priority; }), ['#/properties/priority']);
  assert.deepEqual(changed(s => { s.properties.priority.maximum = 10; }), ['#/properties/priority/maximum']);
  assert.deepEqual(changed(s => { s.properties.priority.enum = [50]; }), ['#/properties/priority/enum']);
  assert.deepEqual(changed(s => { s.$defs.stage.enum.pop(); }), ['#/$defs/stage/enum']);
  assert.deepEqual(changed(s => { s.additionalProperties = true; }), ['#/additionalProperties']);
});
