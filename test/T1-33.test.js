'use strict';
// R1-33: everything that users meet in wz is described, and a command compares the documents with the code.
const test = require('node:test'), assert = require('assert');
const fs = require('fs'), path = require('path');
const { spawnSync } = require('child_process');
const { root, tempFolder, copyTree, git } = require('./helpers.js');

// What the documents describe or link to.
const PARTS = ['core', 'adapters', 'schema', 'engines', 'install', 'packs', 'skills', 'templates', 'workflows', 'docs', 'Tools', 'README.md', 'AGENTS.md', 'CHANGELOG.md', 'LICENSE', 'SECURITY.md', 'package.json', 'wizzed.json'];

test('T1-33 the documents agree with the code, and each thing without a text fails the build', t => {
  const cwd = tempFolder(t);
  for (const part of PARTS) copyTree(path.join(root, part), path.join(cwd, part));
  git(cwd, 'init', '-q', '-b', 'main', '--template=');
  const look = () => { const r = spawnSync(process.execPath, ['Tools/check-documents.js'], { cwd, encoding: 'utf8' }); return { exitCode: r.status, said: (r.stdout + r.stderr).trim().split(/\r?\n/) }; };
  const good = look();
  assert.equal(good.exitCode, 0, good.said.join('\n')); assert.match(good.said.at(-1), /^no errors: \d{3,} names, \d+ links, [1-9]\d* examples?$/);

  // All planted at once, because each run takes seconds; every one must be named by itself.
  const change = (file, from, to) => { const place = path.join(cwd, file), text = fs.readFileSync(place, 'utf8'); assert.ok(text.includes(from), `${file}: ${from}`); fs.writeFileSync(place, text.replace(from, () => to)); };
  change('core/cli.js', 'const commands = {', "const commands = {\n  planted: { usage: 'wz planted', words: [0, 0], options: { deep: { type: 'boolean' } }, run: () => ({}) },");
  change('core/envelope.js', 'limit: 6', 'limit: 6, planted: 7');
  change('core/needs.js', "'use strict';", "'use strict';\nconst planted = { code: 'PLANTED_CODE', from: process.env['WZ_PLANTED'] };");
  change('schema/claim.schema.json', '"properties": {', '"properties": { "plantedField": { "type": "string" },');
  const bad = look();
  assert.equal(bad.exitCode, 1);
  assert.deepEqual(bad.said.slice(0, -1).sort(), ['PLANTED_CODE', 'WZ_PLANTED', 'claim.plantedField', 'exit 7', 'wz planted', 'wz planted --deep'].map(n => `not described: ${n}`).sort());
  assert.equal(bad.said.at(-1), '6 errors');
});
