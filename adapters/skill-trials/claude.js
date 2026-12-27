'use strict';
// Connects the test frame for skills (Tools/skills/trial.js) with Claude Code. Only for trials: it starts one session that keeps nothing.
// The adapter for real work is another one (WP2.01). When that exists, it may take the place of this file.
//   name · version() · place(skill) → its folder in the project · words({ prompt, model, commands }) → the command
//   environment(env) · read(output) → { started: [names], answer, usage: { input, cached, output }, fault }
const os = require('os'), path = require('path');
const { capture } = require('../../core/process.js');

const TOOLS = ['Skill', 'Read', 'Glob', 'Grep', 'Edit', 'Write'], SHELLS = ['Bash', 'PowerShell'];

// Tried with 2.1.356: "--setting-sources project" alone still loads the instructions of the user. They would change every result.
const PERSONAL = path.join(process.env.CLAUDE_CONFIG_DIR ?? path.join(os.homedir(), '.claude'), '**').replaceAll('\\', '/');

module.exports = {
  name: 'claude-code',
  async version() { return (await capture(['claude', '--version'], { cwd: __dirname })).stdout.trim(); },
  place: skill => `.claude/skills/${skill}`,
  words: ({ prompt, model, commands }) => ['claude', '--print', '--output-format', 'stream-json', '--verbose', '--no-session-persistence',
    // Only what lies in the folder of the case: nothing of the person whose computer this is.
    '--setting-sources', 'project', '--settings', JSON.stringify({ claudeMdExcludes: [PERSONAL] }), '--strict-mcp-config', '--mcp-config', '{"mcpServers":{}}',
    '--permission-mode', 'dontAsk', '--tools', [...TOOLS, ...(commands.length ? SHELLS : [])].join(','),
    '--allowedTools', [...TOOLS, ...commands.flatMap(c => SHELLS.map(s => `${s}(${c} *)`))].join(','),
    ...(model ? ['--model', model] : []), '--', prompt],
  // A session that starts another one leaves its marks in the environment. The sign-in does not depend on them.
  environment(env) {
    const own = Object.fromEntries(Object.entries(env).filter(([k]) => !/^(CLAUDECODE|CLAUDE_|WZ_)/i.test(k)));
    return { ...own, CLAUDE_CODE_DISABLE_AUTO_MEMORY: '1', ENABLE_CLAUDEAI_MCP_SERVERS: 'false' };
  },
  read(output) {
    const events = output.split('\n').flatMap(l => { try { return [JSON.parse(l)]; } catch { return []; } }), end = events.findLast(e => e.type === 'result');
    const started = events.filter(e => e.type === 'assistant').flatMap(e => e.message?.content ?? []).filter(c => c.type === 'tool_use' && c.name === 'Skill').map(c => String(c.input?.skill ?? '').split(':').pop());
    if (!end) return { started, answer: null, usage: null, fault: 'its output has no result' };
    const u = end.usage;
    return {
      started, answer: end.result ?? null, fault: end.is_error || end.subtype !== 'success' ? `${end.subtype}: ${end.result ?? ''}` : null,
      usage: u ? { input: (u.input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0), cached: u.cache_read_input_tokens ?? 0, output: u.output_tokens ?? 0 } : null,
    };
  },
};
