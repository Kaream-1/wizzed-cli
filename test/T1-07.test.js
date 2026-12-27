'use strict';
// R1-07: a need counts as present only if its probe command ran and matched.
const test = require('node:test'), assert = require('assert');
const fs = require('fs'), path = require('path');
const { windows, tempFolder } = require('./helpers.js');
const { controller } = require('../core/process-tree.js');
const { probe } = require('../core/needs.js');

// A program that prints a text and ends with a code, in the form that is usual on the system.
function program(folder, name, text, exitCode = 0) {
  fs.mkdirSync(folder, { recursive: true });
  if (windows) fs.writeFileSync(path.join(folder, `${name}.cmd`), `@echo ${text}\r\n@exit /b ${exitCode}\r\n`);
  else fs.writeFileSync(path.join(folder, name), `#!/bin/sh\necho '${text}'\nexit ${exitCode}\n`, { mode: 0o755 });
}

test('T1-07 a fake program of the right name does not count', async t => {
  const cwd = tempFolder(t), tools = path.join(tempFolder(t), 'tools'), control = await controller();
  const key = Object.keys(process.env).find(k => k.toUpperCase() === 'PATH'), before = process.env[key];
  process.env[key] = tools + path.delimiter + before;
  t.after(() => { process.env[key] = before; return control.close(); });
  const ask = () => probe('tool', { probe: ['own-tool', '--version'], match: '^own-tool 3\\.' }, { cwd, control });
  assert.deepEqual(await ask(), { name: 'tool', present: false, reason: 'missing_need', message: 'tool: The program "own-tool" was not found' });
  program(tools, 'own-tool', 'something else 3.1');
  assert.match((await ask()).message, /"something else 3\.1" does not match/);
  program(tools, 'own-tool', 'own-tool 3.1', 1);
  assert.match((await ask()).message, /ended with 1$/, 'the right answer, but it failed');
  program(tools, 'own-tool', 'own-tool 3.1');
  assert.deepEqual(await ask(), { name: 'tool', present: true, reason: null, message: 'tool: present' });
});

test('T1-07 line by line, on both outputs, and with the reason that the profile gives', async t => {
  const cwd = tempFolder(t), control = await controller();
  t.after(() => control.close());
  const ask = (js, match, absent) => probe('x', { probe: [process.execPath, '-e', js], match, ...(absent && { absent }) }, { cwd, control });
  assert.equal((await ask('console.log("notice\\nv3.1")', '^v3\\.1$')).present, true);
  assert.equal((await ask('console.error("v3.1")', '^v3\\.1$')).present, true);
  assert.equal((await ask('console.log("v3.12")', '^v3\\.1$')).present, false);
  for (const reason of ['wrong_system', 'device_absent', 'network_absent']) assert.equal((await ask('process.exit(1)', '', reason)).reason, reason);
});
