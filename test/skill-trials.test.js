'use strict';
// The connection of the test frame for skills to a real agent, without starting it.
const test = require('node:test'), assert = require('assert');
const agent = require('../adapters/skill-trials/claude.js'), stand = require('./trial-agent.js');

const lines = (...events) => events.map(e => JSON.stringify(e)).join('\n'), use = (name, input) => ({ type: 'assistant', message: { content: [{ type: 'text', text: 'x' }, { type: 'tool_use', name, input }] } });
const end = more => ({ type: 'result', subtype: 'success', is_error: false, result: 'Done.', usage: { input_tokens: 3, cache_creation_input_tokens: 4, cache_read_input_tokens: 5, output_tokens: 6 }, ...more });

test('skill trials: the connection and the stand-in have the same parts', () => assert.deepEqual(Object.keys(agent).sort(), Object.keys(stand).sort()));

test('skill trials: started skills, answer, usage and faults are read', () => {
  assert.deepEqual(agent.read(`${lines(use('Skill', { skill: 'tidy' }), use('Read', { skill: 'no' }), end())}\nno json`), { started: ['tidy'], answer: 'Done.', usage: { input: 7, cached: 5, output: 6 }, refused: null, fault: null });
  assert.equal(agent.read(lines(end({ permission_denials: [{ tool_name: 'Bash' }] }))).refused, 1);
  assert.deepEqual(agent.read(lines(end())).started, []);
  assert.match(agent.read(lines(end({ is_error: true, result: 'limit' }))).fault, /limit/);
  assert.match(agent.read(lines(end({ subtype: 'error_max_turns' }))).fault, /error_max_turns/);
  assert.match(agent.read('').fault, /no result/);
});

test('skill trials: a session gets nothing of the person, and only the programs of its case', () => {
  const words = agent.words({ prompt: '--x', model: 'small', commands: ['node'] }), after = w => words[words.indexOf(w) + 1];
  assert.deepEqual(words.slice(-2), ['--', '--x']); assert.equal(after('--model'), 'small'); assert.equal(after('--setting-sources'), 'project');
  assert.match(JSON.parse(after('--settings')).claudeMdExcludes[0], /^[^\\]+\/\*\*$/);
  assert.ok(after('--allowedTools').includes('Bash(node *)')); assert.match(after('--append-system-prompt'), /You may run node, and/); assert.ok(!agent.words({ prompt: 'x', model: null, commands: [] }).join(' ').includes('Bash'));
  const env = agent.environment({ CLAUDECODE: '1', CLAUDE_CODE_SESSION_ID: 'x', WZ_AGENT: 'y', PATH: 'z' });
  assert.deepEqual(env, { PATH: 'z', CLAUDE_CODE_DISABLE_AUTO_MEMORY: '1', ENABLE_CLAUDEAI_MCP_SERVERS: 'false' });
});
