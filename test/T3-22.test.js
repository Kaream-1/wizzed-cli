'use strict';
// R3-22: "not found" is unknown as long as the search is not described as complete.
const test = require('node:test'), assert = require('assert');
const { judge, parse } = require('../core/findings.js');
const { sha256 } = require('../core/records.js');
const { finding } = require('./pack-project.js');

const data = Buffer.from('no match\n'), evidence = [{ kind: 'command', ref: 'search.log', sha256: sha256(data) }];
const missing = more => finding('gone', { statement: 'No file of the tool writes to the registry.', notFound: true, evidence, ...more });
const faults = f => { parse(JSON.stringify(f), 'gone.json', 'gone'); return judge(f, () => data).faults; };

test('T3-22 one finding of each kind', () => {
  assert.deepEqual(faults(missing({ status: 'confirmed', searchComplete: false })), ['that something was not found is "unknown" as long as the search is not described as complete']);
  for (const [status, searchComplete] of [['confirmed', true], ['unknown', false], ['hypothesis', false]]) assert.deepEqual(faults(missing({ status, searchComplete })), [], `${status}, ${searchComplete}`);
  assert.deepEqual(faults(finding('gone', { evidence, searchComplete: false })), [], 'something that was found needs no complete search');
});

test('T3-22 nobody can leave open whether it is about something missing, or how it was searched', () => {
  for (const field of ['notFound', 'searchComplete', 'method', 'limits']) {
    const { [field]: _, ...rest } = missing({ searchComplete: true });
    assert.throws(() => parse(JSON.stringify(rest), 'gone.json', 'gone'), e => e.code === 'INVALID_FILE' && e.errors.some(x => x.message.includes(`${field}: is missing`)), field);
  }
});
