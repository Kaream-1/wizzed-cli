'use strict';
// R3-01: one copy of each skill serves all agents. The names of agents stand only in adapters.
const test = require('node:test'), assert = require('assert');
const { root } = require('./helpers.js');
const { project, skill } = require('./skill-project.js');
const { look } = require('../Tools/skills/look.js');
const { agents } = require('./word-list.json');

test('T3-01 the skills of Wizzed itself have no fault', () => assert.deepEqual(look(root).faults, []));

test('T3-01 the name of an agent in a skill is found, also in a file beside it and in a file name', t => {
  const p = project(t);
  assert.deepEqual(p.faults(), []);
  p.put('skills/tidy/more.md', agents.map(a => `Works with ${a[0].toUpperCase()}${a.slice(1)}.`).join('\n'));
  assert.deepEqual(p.faults(), agents.map((a, i) => `skills/tidy/more.md:${i + 1}: names the agent "${a}" (R3-01)`));
  p.put('skills/tidy/more.md', 'Nothing here.');
  p.put('skills/tidy/SKILL.md', skill('tidy', 'See .cursor/rules'));
  assert.ok(p.faults().includes('skills/tidy/SKILL.md:6: names the agent "cursor" (R3-01)'));
  p.put('skills/tidy/SKILL.md', skill('tidy'));
  p.put('skills/tidy/codex.txt', '');
  assert.deepEqual(p.faults(), ['skills/tidy/codex.txt:0: names the agent "codex" (R3-01)']);
});
