'use strict';
// The security pack as a project uses it: named for its components and run by `wz check --final` with the real engine.
const test = require('node:test'), assert = require('assert');
const fs = require('fs'), path = require('path');
const { git } = require('./helpers.js');
const { claimed } = require('./claimed-project.js');
const { component } = require('./pack-project.js');
const { real } = require('./real-engines.js');
const { sample } = require('./sample-app/faults.js');

const TRAITS = { sound: ['public-access'], weak: ['public-access'], chosen: ['sign-in'], asked: ['sign-in'] };

test('the security pack through wz check: a weakness fails, a missing level fails, and a public component is asked nothing', { skip: real.skip }, async t => {
  const p = await claimed(t, [], {
    change(profile, folder) {
      profile.components = Object.entries(TRAITS).map(([id, traits]) => component(id, { packs: ['security'], traits })); profile.classes = { careful: [], protected: [] };
      for (const c of profile.components) sample(path.join(folder, c.id), c.id === 'weak' ? ['command-from-the-request'] : []);
      fs.writeFileSync(path.join(folder, 'chosen', 'security.json'), JSON.stringify({ schemaVersion: 1, level: 1, requirements: [{ id: 'v5.0.0-1.2.5', state: 'proven', proof: 'server.js' }] }));
    },
    files: Object.fromEntries(Object.keys(TRAITS).map(id => [`${id}/news.txt`, 'new\n'])),
  });
  real.install(p.home, 'code-weaknesses');
  const done = await p.final(), of = (check, id) => done.data.results.find(r => r.check === `security.${check}.${id}`), said = r => fs.readFileSync(r.log, 'utf8');
  for (const [check, id, result] of [['code', 'sound', 'passed'], ['code', 'weak', 'failed'], ['code', 'chosen', 'passed'], ['level', 'sound', 'passed'], ['level', 'weak', 'passed'], ['level', 'chosen', 'passed'], ['level', 'asked', 'failed']]) assert.equal(of(check, id).result, result, `${check}, ${id}: ${of(check, id).message}\n${said(of(check, id))}`);
  assert.match(said(of('code', 'weak')), /server\.js wz-js-command, line \d+/);
  assert.match(said(of('level', 'chosen')), /level 1: 1 of 70 proven/);
  assert.equal(of('code', 'sound').purpose, 'safe');
  assert.equal(git(p.cwd, 'status', '--porcelain'), '', 'nothing is left in the project');
});
