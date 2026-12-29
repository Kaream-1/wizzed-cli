'use strict';
// R3-41: every phase has its parts in both files; every requirement an ID, a scope item, a source and a test. The outline fixes the scope items. And the command.
const test = require('node:test'), assert = require('assert');
const { sessions, draftProject, JOURNEYS, SCOPE_FILE, SPEC_FILE } = require('./draft-project.js');
const { planCommand } = require('../core/plan.js');

test('T3-41 a phase without a scope item of the outline, or without its tables, is written again', async t => {
  const p = await draftProject(t);
  const s = sessions({ 'phase 1': ({ usual, n, write, read }) => { if (n === 2) { write(SCOPE_FILE, read(SCOPE_FILE).split('\n## Phase 1')[0]); write(SPEC_FILE, read(SPEC_FILE).split('\n## Phase 1')[0]); } const v = usual(); if (n === 1) { write(SCOPE_FILE, read(SCOPE_FILE).replace(/^\| S1-2 .*\n/m, '')); write(SPEC_FILE, read(SPEC_FILE).replace(/^\| WP1.*\n/gm, '')); } return v; } });
  await p.draft(s, p.named); await p.draft(s, [], { answers: p.answers });
  const both = s.seen.filter(x => x.name === 'phase 1'); assert.equal(both.length, 2);
  assert.match(both[1].asked.task, /the scope item S1-2 of the outline is missing/); assert.match(both[1].asked.task, /phase 1 has no table of work packages/);
  for (const w of ['### Out of scope', '### Failure behaviour', 'S1-2: Finding notes', 'never more', 'No days and no dates']) assert.ok(both[0].asked.task.includes(w), w);
});

test('T3-41 more than two phases: a file for each, and code sorts packages and gives them their IDs', async t => {
  const phases = ['One', 'Two', 'Three'].map(name => ({ name, items: ['Thing'] })), seen = [];
  const filled = (file, n) => file.replaceAll('<n>', String(n)).replace(/<[^>]*>/g, 'words');
  const forms = f => require('fs').readFileSync(require('path').join(__dirname, '..', 'templates', 'product-plan', f), 'utf8');
  const s = sessions({
    outline: ({ write }) => { write('docs/plan/scope/index.md', filled(forms('scope/index.md').replace(/^\| O<n>.*\n/m, ''), 1)); return { phases }; },
    architecture: ({ write }) => { write('docs/plan/specification/architecture.md', filled(forms('specification/architecture.md').replace(/^\| A<n>.*\n/m, ''), 1)); return { done: true, open: [] }; },
    phase: ({ asked, write }) => { const n = +/phase (\d)/.exec(asked.task)[1], [, scope, spec] = /its scope into (\S+) and its specification into (\S+)\. /.exec(asked.task); seen.push(scope, spec); if (n === 1) write('journeys.json', JSON.stringify(JOURNEYS));
      write(scope, filled(forms('scope/phase-NN-name.md'), n)); write(spec, filled(forms('specification/phase-NN-name.md'), n).replace(/^\| R\d-02 .*\n/m, '').replace(/^\| WP(\d)\.02.*\n/m, '').replace(/WP(\d)\.01/, 'WP$1.07')); return { done: true, open: [] }; },
  });
  const p = await draftProject(t); await p.draft(s, p.named);
  const r = await p.draft(s, [], { answers: p.answers });
  assert.equal(r.state, 'ready');
  assert.deepEqual(seen.slice(0, 2), ['docs/plan/scope/phase-01-one.md', 'docs/plan/specification/phase-01-one.md']);
  assert.match(p.show('docs/plan/specification/phase-03-three.md'), /\| WP3\.01 \| 1 \|/); assert.match(p.show('docs/plan/requirements.md'), /R3-01/);
});

test('T3-41 the command shows the questions, and refuses what does not fit together', async t => {
  const p = await draftProject(t), wz = (words, options) => planCommand.run({ words, options, cwd: p.cwd });
  await p.draft(sessions(), p.named);
  const r = await wz([], { draft: true });
  assert.equal(r.data.state, 'questions'); assert.match(r.text, /1\. Who may take a share back\?[\s\S]*Recommended: Only its owner[\s\S]*--answers <file>/);
  for (const [words, options] of [[['a', 'b'], { adopt: true }], [['a'], { page: true }], [[], { page: true, whole: true }], [[], { check: true, answers: 'x' }], [[], { draft: true, page: true }], [[], { draft: true, reason: 'x' }]]) await assert.rejects(wz(words, options), e => e.code === 'WRONG_USE', JSON.stringify(options));
});
