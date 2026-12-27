'use strict';
// Checks the skills of Wizzed: size, words, promises, cases, results and origin (R3-01 to R3-05, R3-55, R3-56). It starts no agent and
// changes nothing. usage: node Tools/check-skills.js [--promises] [<folder>]     --promises also lists every "must" for the reviewer.
const path = require('path');
const { parseArgs } = require('util');
const { look } = require('./skills/look.js');

const { values, positionals } = parseArgs({ allowPositionals: true, options: { promises: { type: 'boolean' } } });
const { faults, notes, promises, counts } = look(path.resolve(positionals[0] ?? path.join(__dirname, '..')));
if (values.promises) for (const p of promises) console.log(`${p.file}:${p.line}: ${p.text}`);
for (const n of notes) console.log(`note: ${n}`);
if (faults.length) { console.log(`${faults.join('\n')}\n${faults.length} ${faults.length === 1 ? 'error' : 'errors'}`); process.exitCode = 1; }
else console.log(`no errors: ${counts.skills} skills, ${counts.borrowed} borrowed texts, about ${counts.tokens} tokens in every session`);
