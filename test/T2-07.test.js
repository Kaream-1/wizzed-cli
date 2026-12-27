'use strict';
// R2-07: records hold no source code, log text or secret.
const { test } = require('node:test'), assert = require('assert');
const fs = require('fs');
const { claimed, node } = require('./claimed-project.js');

const MARK = 'printed-marker-4711', KEY = 'AKIA' + 'IOSFODNN7EXAMPLE', SOURCE = 'line-of-the-source';

test('T2-07 a marker, a dummy key and a line of source are in the log, but in no record', async t => {
  const print = `console.log(${JSON.stringify(`${MARK} ${KEY}`)}); console.error(process.env.SOME_TOKEN, require('fs').readFileSync('src.txt', 'utf8'));`;
  const p = await claimed(t, [node('good', print), node('bad', `${print} process.exit(1)`), node('slow', `${print} setInterval(() => {}, 1000)`, { timeoutSeconds: 1 }), node('need', '', { needs: ['tool'] })],
    { files: { 'src.txt': SOURCE }, change: q => { q.needs = { tool: { probe: [process.execPath, '-e', print], match: '^never$' } }; } });
  const env = { WZ_SESSION: 'one', SOME_TOKEN: 'token-in-the-environment' };
  const r = await p.final(env); await p.wz(['check'], env);
  assert.equal(p.records().length, 8);
  const secrets = new RegExp([MARK, KEY, SOURCE, env.SOME_TOKEN].join('|'));
  assert.match(fs.readFileSync(r.data.results[0].log, 'utf8'), new RegExp(`${MARK} ${KEY}\\n${env.SOME_TOKEN} ${SOURCE}`));
  for (const f of p.records()) assert.doesNotMatch(f + fs.readFileSync(f, 'utf8'), secrets);
});
