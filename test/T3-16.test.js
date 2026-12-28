'use strict';
// R3-16: an engine entry has version, checksum, licence, isolation and a test command, and a pack uses only engines of the list.
const test = require('node:test'), assert = require('assert');
const engines = require('../core/engines.js');
const { pack, readable, prints } = require('./pack-project.js');

const sample = () => structuredClone(engines.list().engines.find(e => e.id === 'secrets'));
const read = entry => { try { engines.parse(JSON.stringify({ schemaVersion: 1, engines: [entry] }), 'engines.json'); return []; } catch (e) { if (e.code !== 'INVALID_FILE') throw e; return e.errors.map(x => x.message); } };
const check = (run, more) => ({ id: 'look', purpose: 'safe', run, cwd: '.', when: ['**'], needs: [], stage: 'fast', timeoutSeconds: 60, ...more });

test('T3-16 one sample entry passes, and without each of the five it fails', () => {
  assert.deepEqual(read(sample()), []);
  for (const field of ['version', 'licence', 'isolation', 'test', 'sums']) { const e = sample(); delete e[field]; assert.ok(read(e).some(m => m.endsWith(`${field}: is missing`)), field); }
  const e = sample(); e.files[0].sha256 = 'abc';
  assert.match(read(e)[0], /files\[0\]\.sha256: "abc" is not a valid sha256/);
});

test('T3-16 a pack uses only programs of the list, or tools of the project that it asks for', () => {
  const tool = { needs: { tool: { probe: [process.execPath, '--version'], match: '' } } };
  assert.deepEqual(readable(pack('p', { engines: ['secrets'], checks: [check(['wz:secrets', 'dir'])] })), []);
  assert.deepEqual(readable(pack('p', { ...tool, checks: [check([process.execPath, 'x.js'], { needs: ['tool'] })] })), []);
  const asks = { needs: { own: { probe: ['wz:runtime', '{pack}/ready.js', '{component}'], match: '' } } };
  assert.deepEqual(readable(pack('p', { ...asks, engines: ['runtime'] })), []);
  for (const [says, more] of [
    [/^engines\[0\]: "strange" is not in the list/, { engines: ['strange'] }],
    [/^checks\[0\]\.run: "wz:secrets" is not declared under engines/, { checks: [check(['wz:secrets'])] }],
    [/^checks\[0\]\.run: starts "curl", which is neither/, { checks: [check(['curl', 'https://example.invalid/tool'])] }],
    [/^checks\[0\]\.run: starts ".*", which is neither/, { ...tool, checks: [check(prints('x'))] }],
    [/^checks\[0\]\.engines\[0\]: "browser" is not declared/, { ...tool, checks: [check([process.execPath], { needs: ['tool'], engines: ['browser'] })] }],
    [/^needs\.own\.probe: "wz:runtime" is not declared under engines/, asks],
    [/^checks\[0\]\.needs\[0\]: "other" is not declared/, { checks: [check([process.execPath], { needs: ['other'] })] }],
  ]) assert.match(readable(pack('p', more))[0] ?? 'nothing', says);
});
