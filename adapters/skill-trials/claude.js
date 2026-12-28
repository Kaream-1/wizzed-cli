'use strict';
// Connects the test frame for skills (Tools/skills/trial.js) with Claude Code. Only for trials: it starts one session that keeps nothing.
// The adapter for real work is another one (WP2.01). When that exists, it may take the place of this file.
//   name · version() · place(skill) → its folder in the project · words({ prompt, model, commands, session }) → the command
//   session: only for a talk, { id, goesOn }. It is kept from one answer to the next · forget(id) removes it afterwards
//   environment(env) · read(output) → { started: [names], answer, usage: { input, cached, output }, refused, fault }
const fs = require('fs'), os = require('os'), path = require('path');
const { capture } = require('../../core/process.js');

const TOOLS = ['Skill', 'Read', 'Glob', 'Grep', 'Edit', 'Write'], SHELL = 'Bash';

// Nobody watches a trial, so a session gets only the programs of its case, not the whole shell as in real work. The agent refuses what it
// cannot take apart, such as a loop or a variable. The first pilot for `build` lost its commits that way; this text tells every session the same.
const PLAIN = commands => `Each shell command is checked before it runs. You may run ${commands.join(', ')}, and commands that only read, such as cat, ls, grep and head. Write each command plainly, best one at a time: no loop, no variable such as $? or \${NAME}, no $(…), no script around it. You are already in the right folder. If a command is refused, its form was too complicated: write it more simply and go on.`;

// Tried with 2.1.356: "--setting-sources project" alone still loads the instructions of the user. They would change every result.
const HOME = process.env.CLAUDE_CONFIG_DIR ?? path.join(os.homedir(), '.claude'), PERSONAL = path.join(HOME, '**').replaceAll('\\', '/');

module.exports = {
  name: 'claude-code',
  async version() { return (await capture(['claude', '--version'], { cwd: __dirname })).stdout.trim(); },
  place: skill => `.claude/skills/${skill}`,
  words: ({ prompt, model, commands, session }) => ['claude', '--print', '--output-format', 'stream-json', '--verbose', ...(session ? [session.goesOn ? '--resume' : '--session-id', session.id] : ['--no-session-persistence']),
    // Only what lies in the folder of the case: nothing of the person whose computer this is.
    '--setting-sources', 'project', '--settings', JSON.stringify({ claudeMdExcludes: [PERSONAL] }), '--strict-mcp-config', '--mcp-config', '{"mcpServers":{}}',
    '--permission-mode', 'dontAsk', '--tools', [...TOOLS, ...(commands.length ? [SHELL] : [])].join(','),
    '--allowedTools', [...TOOLS, ...commands.map(c => `${SHELL}(${c} *)`)].join(','),
    ...(commands.length ? ['--append-system-prompt', PLAIN(commands)] : []),
    ...(model ? ['--model', model] : []), '--', prompt],
  // A session that starts another one leaves its marks in the environment. The sign-in does not depend on them.
  environment(env) {
    const own = Object.fromEntries(Object.entries(env).filter(([k]) => !/^(CLAUDECODE|CLAUDE_|WZ_)/i.test(k)));
    return { ...own, CLAUDE_CODE_DISABLE_AUTO_MEMORY: '1', ENABLE_CLAUDEAI_MCP_SERVERS: 'false' };
  },
  // Only the files with this ID, which the trial made up itself, and their folder if nothing else lies in it.
  forget(id) {
    const all = path.join(HOME, 'projects');
    if (!/^[0-9a-f-]{36}$/.test(id) || !fs.existsSync(all)) return;
    for (const place of fs.readdirSync(all).map(n => path.join(all, n))) {
      if (!fs.existsSync(path.join(place, `${id}.jsonl`))) continue;
      fs.rmSync(path.join(place, `${id}.jsonl`)); fs.rmSync(path.join(place, id), { recursive: true, force: true });
      try { fs.rmdirSync(place); } catch { /* Something else lies there, so it stays. */ }
    }
  },
  read(output) {
    const events = output.split('\n').flatMap(l => { try { return [JSON.parse(l)]; } catch { return []; } }), end = events.findLast(e => e.type === 'result');
    const started = events.filter(e => e.type === 'assistant').flatMap(e => e.message?.content ?? []).filter(c => c.type === 'tool_use' && c.name === 'Skill').map(c => String(c.input?.skill ?? '').split(':').pop());
    if (!end) return { started, answer: null, usage: null, refused: null, fault: 'its output has no result' };
    const u = end.usage;
    return {
      started, answer: end.result ?? null, fault: end.is_error || end.subtype !== 'success' ? `${end.subtype}: ${end.result ?? ''}` : null,
      usage: u ? { input: (u.input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0), cached: u.cache_read_input_tokens ?? 0, output: u.output_tokens ?? 0 } : null,
      refused: Array.isArray(end.permission_denials) ? end.permission_denials.length : null,
    };
  },
};
