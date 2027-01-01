'use strict';
// Claude Code: translates start, permission, usage and result between wz and the program. It decides nothing (Architecture, section 2).
// Read in the maker's documentation (code.claude.com/docs: headless, permissions, env-vars, agent-sdk/typescript) and tried with version 2.1.356.
const fs = require('fs'), os = require('os'), path = require('path');
const manifest = require('./adapter.json');

// Its output is one JSON object per line. The last line of a session that was stopped can be cut off.
const events = text => text.split('\n').flatMap(line => { try { const e = JSON.parse(line); return e && typeof e === 'object' ? [e] : []; } catch { return []; } });

// --- Permission. The settings of the user are not loaded: their hooks, memory and permissions would steer the session.
// What the user forbids there stays forbidden all the same, and `permissionFloor` in adapter.json is forbidden to every session on every device. A file that cannot be read stops the start: something could be missing.
const userSettings = env => path.join(env.CLAUDE_CONFIG_DIR ?? path.join(env.USERPROFILE ?? env.HOME ?? os.homedir(), '.claude'), 'settings.json');
function userRefusals(env) {
  const file = userSettings(env);
  let text;
  try { text = fs.readFileSync(file, 'utf8'); } catch (e) { if (e.code === 'ENOENT') return []; throw e; }
  const deny = JSON.parse(text.replace(/^\uFEFF/, '')).permissions?.deny ?? [];
  if (!Array.isArray(deny) || deny.some(rule => typeof rule !== 'string')) throw new Error('permissions.deny is not a list of texts');
  return deny;
}

// One ban of the owner as rules of the program, or the reason why there is none (code.claude.com/docs: permissions). Its deny rules also hold
// for subagents. A rule ending in " *" covers the bare command only if it has no other "*", so both are always given.
function forbid({ kind, words, path: place }) {
  const text = kind === 'command' ? words.join(' ') : place;
  if (/[()]/.test(text)) return 'a rule of this agent cannot hold a round bracket';
  if (kind !== 'command' && /[[\]]|\s$/.test(text)) return 'this agent reads a square bracket, and a space at the end of a path, in another way';
  if (kind !== 'command') return [`${kind === 'read' ? 'Read' : 'Edit'}(${place.startsWith('**/') ? `//${place}` : place.replace(/^([A-Za-z]):\//, (_, drive) => `//${drive.toLowerCase()}/`).replace(/^\/(?!\/)/, '//')})`];
  if (/:\*$|\\\*/.test(text)) return 'this agent reads ":*" at the end, and "*" after a backslash, in another way';
  return ['Bash', 'PowerShell'].flatMap(tool => [text, `${text} *`].map(t => `${tool}(${t.replaceAll('\\', '\\\\')})`));
}

// The places that no session may read, as "~/…" or "**/…". The isolation is tried with a marker at each of them (core/isolation.js).
const secretPlaces = () => manifest.permissionFloor.flatMap(rule => rule.match(/^Read\((?:\/\/)?(.+)\)$/)?.[1] ?? []);

// The way back: which bans stand in the settings of the user. { bans, other }. `other`: rules that a ban of the owner cannot say. `partly` of a
// ban: the settings hold less than the ban does, for example only one of the two shells, or only the exact text of a command.
const TOOLS_OF = { Bash: 'command', PowerShell: 'command', Read: 'read', Edit: 'change', Write: 'change', NotebookEdit: 'change' };
function settingsBans(env) {
  const bans = [], other = [], deny = userRefusals(env), whole = r => deny.includes(r) || (!r.includes('*') && deny.includes(r.replace(/\)$/, ' *)')));
  for (const rule of deny) {
    const [, tool, text] = rule.match(/^(\w+)\(([^()]+)\)$/) ?? [], kind = Object.hasOwn(TOOLS_OF, tool ?? '') ? TOOLS_OF[tool] : null;
    if (kind === 'command') {
      const words = text.replace(/(:| )\*$/, '').replaceAll('\\\\', '\\').split(/\s+/).filter(Boolean);
      if (words.some(w => !/^\*+$/.test(w)) && Array.isArray(forbid({ kind, words }))) { bans.push({ id: rule, kind, words }); continue; }
    } else if (kind && /^(\/\/|~\/)[^\\]+$/.test(text) && !/(^|\/)\.\.?(\/|$)/.test(text)) {
      const place = text.replace(/^\/\/(?=\*\*\/)/, '').replace(/^\/\/([A-Za-z])\//, (_, drive) => `${drive.toUpperCase()}:/`).replace(/^\/\//, '/');
      if (/^(\*\*\/|~\/|\/|[A-Z]:\/)./.test(place) && Array.isArray(forbid({ kind, path: place }))) { bans.push({ id: rule, kind, paths: [place] }); continue; }
    }
    other.push(rule);
  }
  return { bans: bans.map(b => ({ ...b, partly: !forbid({ ...b, path: b.paths?.[0] }).every(whole) })), other };
}

// The tool servers (MCP) that a session started by hand gets, [{ name, where }]: for every project, for this one, or from the file of the project.
// Only names leave this function: the same files hold addresses, keys and who is signed in. A session of wz gets none of them (--strict-mcp-config).
function toolServers({ folder, env }) {
  const own = path.join(env.CLAUDE_CONFIG_DIR ?? env.USERPROFILE ?? env.HOME ?? os.homedir(), '.claude.json'), same = f => path.resolve(f).replace(/\\/g, '/').replace(/^[a-z]:/, d => d.toUpperCase());
  const read = file => { let text; try { text = fs.readFileSync(file, 'utf8'); } catch (e) { if (e.code === 'ENOENT') return {}; throw new Error(`${path.basename(file)} cannot be read (${e.code})`); } try { return JSON.parse(text.replace(/^\uFEFF/, '')) ?? {}; } catch { throw new Error(`${path.basename(file)} is not JSON`); } };
  const names = (list, where) => list && typeof list === 'object' && !Array.isArray(list) ? Object.keys(list).map(name => ({ name, where })) : [], all = read(own);
  const here = folder ? Object.entries(all.projects ?? {}).filter(([f]) => same(f) === same(folder)).flatMap(([, p]) => names(p?.mcpServers, 'this project')) : [];
  return [...names(all.mcpServers, 'every project'), ...here, ...(folder ? names(read(path.join(folder, '.mcp.json')).mcpServers, 'the file .mcp.json of this project') : [])];
}

// What starts one session: { words, files }. The task is given over standard input, so no shell ever reads it.
// `goesOn`: the number of a session that was cut off. This one begins with a copy of its conversation, under its own number, and the old one stays as it is.
// `talks`: its input stays open, and each thing said to it is a line from `input`.
// `folders`: more places that it may read. `rights` is "read", "edit" or "use" (run programs, but no tool that writes a file), `forbidden` a list of rules from `forbid`; `folder` is the session's own and gets `files`.
const WORDS = { read: manifest.readOnly, edit: manifest.editing, use: manifest.using };
function session({ rights, forbidden = [], folders = [], model, sessionId, goesOn = null, talks = false, folder, env }) {
  const file = (folder.startsWith('/') ? path.posix : path).join(folder, 'settings.json'); // In an isolation the folder is one of its own system.
  const forbids = [...new Set([...manifest.permissionFloor, ...userRefusals(env), ...forbidden])], settings = { autoMemoryEnabled: false, permissions: { deny: forbids, disableBypassPermissionsMode: 'disable' } };
  return {
    words: [...manifest.program, ...manifest.headless, ...WORDS[rights], ...(goesOn ? manifest.goingOn.map(w => w.replace('{session}', goesOn)) : []), ...(talks ? manifest.talking : []), '--model', model, '--session-id', sessionId, '--settings', file, ...folders.flatMap(f => ['--add-dir', f])],
    files: { [file]: JSON.stringify(settings, null, 1) }, forbids,
  };
}

// --- Result
const TOKENS = { input: 'inputTokens', output: 'outputTokens', cacheRead: 'cacheReadInputTokens', cacheWrite: 'cacheCreationInputTokens' };
// The sum over all models of the session, its subagents included. Null if one number is missing: a part would look like the whole.
function tokensOf(end) {
  const models = Object.values(end?.modelUsage ?? {}), sum = Object.fromEntries(Object.entries(TOKENS).map(([name, field]) => [name, models.reduce((n, m) => n + (Number.isFinite(m[field]) ? m[field] : NaN), 0)]));
  return models.length && Object.values(sum).every(Number.isFinite) ? sum : null;
}
// The program adds the first by itself; it only ends the session. The second is its older name for "Agent", which its report still uses.
const ALWAYS = ['EndConversation', 'Task'];
const toolsOf = words => words[words.indexOf('--tools') + 1].split(',');

const NETWORK = /API Error.*(overloaded|connection error|ECONNRESET|ECONNREFUSED|ETIMEDOUT|ENOTFOUND|EAI_AGAIN|fetch failed|socket hang up)/i;
// `outside`: the service or the network failed. `excess`: the session could do more than it was given.
// outcome: "finished", "failed", "limit" (of the plan) or "unavailable" (the session gave no result). `reason` is null only for "finished".
function result(text, { rights, sessionId }) {
  const all = events(text), init = all.find(e => e.type === 'system' && e.subtype === 'init'), end = all.findLast(e => e.type === 'result');
  const found = {
    session: init?.session_id ?? null, model: init?.model ?? null, version: init?.claude_code_version ?? null, answer: typeof end?.result === 'string' ? end.result : null,
    refused: Array.isArray(end?.permission_denials) ? end.permission_denials.length : null, subagents: end?.subagent_stats?.spawned ?? null, tokens: tokensOf(end),
  };
  const is = (outcome, reason = null) => ({ ...found, outcome, reason });
  if (!init) return is('unavailable', 'the program did not report the start of a session');
  if (init.session_id !== sessionId) return is('failed', 'the program started another session than the one that was asked for');
  const allowed = [...toolsOf(WORDS[rights]), ...ALWAYS], more = (init.tools ?? ['no list of tools']).filter(t => !allowed.includes(t));
  if (more.length) return { ...is('failed', `the session had more rights than it was given: ${more.join(', ')}`), excess: true };
  // What was used, also by a subagent: it never gets more rights than its session (R4-60). A call that was refused is no use.
  const calls = all.flatMap(e => Array.isArray(e.message?.content) ? e.message.content : []), worked = new Set(calls.filter(c => c.type === 'tool_result' && !c.is_error).map(c => c.tool_use_id));
  const used = [...new Set(calls.filter(c => c.type === 'tool_use' && worked.has(c.id) && !allowed.includes(c.name)).map(c => c.name))];
  if (used.length) return { ...is('failed', `the session or a subagent of it used a tool that it was not given: ${used.join(', ')}`), excess: true };
  const rejected = all.some(e => e.type === 'rate_limit_event' && e.rate_limit_info?.status === 'rejected');
  if (!end) return rejected ? is('limit', 'the limit of the plan is reached') : is('unavailable', 'the session ended without a result');
  if (end.subtype === 'success' && end.is_error === false) return is('finished');
  if (rejected || end.api_error_status === 429) return is('limit', 'the limit of the plan is reached');
  if (end.api_error_status >= 500 || (end.is_error && NETWORK.test(String(end.result)))) return { ...is('failed', `the service or the network failed${end.api_error_status ? `: ${end.api_error_status}` : ''}`), outside: true };
  return is('failed', [end.subtype, end.api_error_status].filter(x => x && x !== 'success').join(' ') || 'the program reports an error');
}

// --- Going on, a word of the owner, and the list of sessions (R4-62, R4-63). Tried with version 2.1.356 (docs/adr/0043).
// `id` comes back in the output as soon as the session has read it.
const input = (text, id) => `${JSON.stringify({ type: 'user', uuid: id, message: { role: 'user', content: [{ type: 'text', text }] }, parent_tool_use_id: null })}\n`;
// Whether the session began, and what arrived in it.
function heard(text) {
  const all = events(text);
  return { began: all.some(e => e.type === 'system' && e.subtype === 'init'), ids: all.filter(e => e.type === 'user' && e.isReplay).map(e => e.uuid) };
}

// What was said and done, [{ who: "agent", "tool" or "owner", text }], the oldest first. Never what the model thought, and nothing of a subagent.
function conversation(text) {
  const told = c => [c.content].flat().map(x => typeof x === 'string' ? x : x?.text ?? '').join('');
  return events(text).filter(e => !e.parent_tool_use_id && ['assistant', 'user'].includes(e.type)).flatMap(e => [e.message?.content ?? []].flat().map(c => typeof c === 'string' ? { type: 'text', text: c } : c).flatMap(c =>
    c.type === 'text' ? [{ who: e.type === 'assistant' ? 'agent' : 'owner', text: c.text }] : c.type === 'tool_use' ? [{ who: 'agent', text: `${c.name}: ${JSON.stringify(c.input)}` }] : c.type === 'tool_result' ? [{ who: 'tool', text: told(c) }] : []));
}

// The sessions that the program keeps for a folder, [{ id, at }], the newest first. The name of their place is made from that of the folder, and a long one is cut.
const LONGEST = 200;
function sessions({ folder, env }) {
  const all = path.join(path.dirname(userSettings(env)), 'projects'), names = [...new Set([folder, fs.existsSync(folder) ? fs.realpathSync.native(folder) : folder])].map(f => f.replace(/[^A-Za-z0-9]/g, '-'));
  const here = n => names.some(w => n === w || (w.length > LONGEST && n.startsWith(w.slice(0, LONGEST))));
  let places;
  try { places = fs.readdirSync(all).filter(here); } catch (e) { if (e.code === 'ENOENT') return []; throw e; }
  return places.flatMap(p => fs.readdirSync(path.join(all, p)).filter(f => f.endsWith('.jsonl')).map(f => ({ id: f.slice(0, -6), at: fs.statSync(path.join(all, p, f)).mtime.toISOString() }))).sort((a, b) => a.at < b.at ? 1 : -1);
}

// --- Usage. The program asks its maker for the state of the plan; no model is used, and nothing is counted here (AR-09).
const usageQuery = () => ({ words: [...manifest.program, ...manifest.usageReader], input: '/usage' });
const WINDOWS = { session: 'five-hour', weekly_all: 'weekly' };
const keyOf = ({ kind, scope }) => WINDOWS[kind] ?? [kind, scope?.model?.display_name, scope?.surface?.display_name].filter(Boolean).join(':');

// { windows } or { reason }
function usage(text) {
  const message = events(text).findLast(e => e.usage_report), limits = message?.usage_report.rate_limits?.limits;
  if (!message) return { reason: 'the program gave no usage report. Is it signed in with a plan?' };
  if (!Array.isArray(limits)) return { reason: 'the program could not get the limits of the plan' };
  if (/last-known/i.test(JSON.stringify(message.message?.content ?? ''))) return { reason: 'the program only knows an old reading' };
  return { windows: limits.map(l => ({ windowKey: keyOf(l), usedPercent: l.percent, resetsAt: l.resets_at })) };
}

// --- Sign-in. The answer of the program also names the account and its organisation. Only these two values leave this function (R4-61).
function signIn(text) {
  let said;
  try { said = JSON.parse(text); } catch { return { signedIn: 'unknown', endsAt: null }; }
  const ends = typeof said?.loginExpiresAt === 'number' ? said.loginExpiresAt * (said.loginExpiresAt < 1e12 ? 1000 : 1) : Date.parse(said?.loginExpiresAt), at = new Date(ends);
  return { signedIn: typeof said?.loggedIn === 'boolean' ? said.loggedIn : 'unknown', endsAt: Number.isNaN(at.getTime()) ? null : at.toISOString() };
}

// --- What a session does, while it runs (R4-32, R4-33). `read` takes the next whole lines of its output, and `said` tells what is known so far:
//   files     paths that its own tools wrote       programs  [{ text, exitCode }], where null means that no exit code was told
//   refused   how many actions were refused        contextPercent  of the window, or null       compactions
// `ran` also gives what each program printed, [{ text, output }]. Nobody writes that down.
//   turn      "working", or "over" or "failed" since its last result
//   busy      a tool is at work                     compacting: it announced that it shortens its conversation. That stays true
const WRITING = { Write: 'file_path', Edit: 'file_path', NotebookEdit: 'notebook_path' }, SHELLS = ['Bash', 'PowerShell'];
function follower() {
  const files = new Set(), programs = [], outputs = new Map(), open = new Map();
  let refused = 0, tokens = null, window = manifest.contextWindow, compactions = 0, compacting = false, turn = 'working';
  function take(e) {
    if (['assistant', 'user'].includes(e.type)) turn = 'working'; else if (e.type === 'result') turn = e.is_error ? 'failed' : 'over';
    const content = Array.isArray(e.message?.content) ? e.message.content : [];
    if (e.type === 'assistant') {
      for (const c of content) if (c.type === 'tool_use') {
        if (c.input?.[WRITING[c.name]]) files.add(c.input[WRITING[c.name]]);
        const program = SHELLS.includes(c.name) ? { text: String(c.input?.command ?? ''), exitCode: null } : null;
        if (program) programs.push(program);
        open.set(c.id, program);
      }
      // A subagent has a window of its own.
      const u = e.message?.usage, sum = u && !e.parent_tool_use_id ? [u.input_tokens, u.cache_read_input_tokens, u.cache_creation_input_tokens, u.output_tokens].reduce((n, x) => n + (x ?? 0), 0) : 0;
      if (sum) tokens = sum;
    } else if (e.type === 'user') {
      for (const c of content) if (c.type === 'tool_result') {
        const program = open.get(c.tool_use_id), told = [c.content].flat().map(x => typeof x === 'string' ? x : x?.text ?? '').join('');
        if (program) outputs.set(program, told);
        if (program) program.exitCode = c.is_error ? +(told.match(/^Exit code (\d+)/)?.[1] ?? NaN) : 0;
        if (Number.isNaN(program?.exitCode)) program.exitCode = null;
        open.delete(c.tool_use_id);
      }
    } else if (e.type === 'system') {
      if (e.subtype === 'permission_denied') refused++;
      if (e.subtype === 'status' && e.status === 'compacting') compacting = true;
      if (e.subtype === 'compact_boundary') { compactions++; tokens = e.compact_metadata?.post_tokens ?? null; }
    } else if (e.type === 'result') window = Object.values(e.modelUsage ?? {}).find(m => m.contextWindow)?.contextWindow ?? window;
  }
  return {
    read: text => { for (const e of events(text)) take(e); },
    ran: () => programs.map(p => ({ text: p.text, output: outputs.get(p) ?? '' })),
    said: () => ({ files: [...files], programs: programs.map(p => ({ ...p })), refused, contextPercent: tokens === null ? null : Math.min(100, Math.round(tokens / window * 100)), compactions, compacting, turn, busy: open.size > 0 }),
  };
}

// --- Start skill (R3-57). Tried with version 2.1.356: skills for all projects follow this variable, and a session of wz sees none of them.
const startSkillFolder = env => env.CLAUDE_CONFIG_DIR ? path.join(env.CLAUDE_CONFIG_DIR, 'skills') : null;

// --- Early warning (R4-35), for sessions that a person starts by hand. A session of wz loads no settings, so there nothing of this runs.
// Read in the maker's documentation (code.claude.com/docs: hooks). A command that ends with 2 stops the tool; every other number only gives
// a notice. So the line never ends with 2: a fault in wz, or an older wz without this command, must not stop anybody. Without wz it is silent.
const EDITS = Object.keys(WRITING).join('|');
const settings = () => {
  const command = 'w="$HOME/.wizzed/bin/wz"; [ -f "$w" ] || w="$w.cmd"; [ ! -f "$w" ] || "$w" early claude || exit 1', hook = timeout => [{ type: 'command', shell: 'bash', command, timeout }];
  return { file: '.claude/settings.json', text: JSON.stringify({ hooks: { SessionStart: [{ hooks: hook(120) }], PreToolUse: [{ matcher: EDITS, hooks: hook(30) }] } }, null, 2) };
};
function read(text) {
  const e = JSON.parse(text.replace(/^\uFEFF/, ''));
  if (e.hook_event_name === 'SessionStart') return { kind: 'start', folder: e.cwd };
  const file = e.hook_event_name === 'PreToolUse' && e.tool_input?.[WRITING[e.tool_name]];
  return file ? { kind: 'edit', files: [path.resolve(e.cwd, file)] } : null;
}
const answer = (kind, text) => JSON.stringify({ hookSpecificOutput: kind === 'start' ? { hookEventName: 'SessionStart', additionalContext: text } : { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: text } });
const early = { settings, read, answer };

// --- Usage guard (R4-59), for sessions that a person starts. A session of wz loads no settings. Read in the maker's documentation
// (code.claude.com/docs: hooks): with asyncRewake a hook runs beside the session, and one that ends with 2 wakes it with its text, also when it
// rests. Its timeout counts, so it is longer than a week. The line in guard.json makes 2 only from an answer; every fault is silent.
const OURS = '# Wizzed usage guard', ANOTHER = /usage[-_ ]?guard|(usage|rate|plan)[-_ ]?limit/i;
const ourHook = h => String(h?.command ?? '').endsWith(OURS), otherHook = h => !ourHook(h) && ANOTHER.test([h?.command, h?.args].flat().join(' '));
function groupsOf(settings) {
  if (settings === null || typeof settings !== 'object' || Array.isArray(settings)) throw new Error('the settings are not an object');
  const { hooks = {} } = settings;
  if (hooks === null || typeof hooks !== 'object' || Object.values(hooks).some(l => !Array.isArray(l) || l.some(g => !Array.isArray(g?.hooks)))) throw new Error('"hooks" has another form than expected');
  return hooks;
}
const guard = {
  file: userSettings,
  look(settings) {
    const hooks = Object.entries(groupsOf(settings));
    const ours = hooks.map(([event, groups]) => [event, groups.map(g => ({ ...g, hooks: g.hooks.filter(ourHook) })).filter(g => g.hooks.length)]).filter(([, groups]) => groups.length);
    return { entry: ours.length ? { hooks: Object.fromEntries(ours) } : null, foreign: hooks.some(([, groups]) => groups.some(g => g.hooks.some(otherHook))), off: settings.disableAllHooks === true };
  },
  put(settings, entry) {
    const { hooks: before, ...others } = settings, hooks = {};
    for (const [event, groups] of Object.entries(groupsOf(settings))) {
      // Only a group that held nothing but ours goes, and an event only with its last group.
      const rest = groups.flatMap(g => { if (!g.hooks.some(ourHook)) return [g]; const left = g.hooks.filter(h => !ourHook(h)); return left.length ? [{ ...g, hooks: left }] : []; });
      if (rest.length || !groups.length) hooks[event] = rest;
    }
    for (const [event, groups] of Object.entries(entry?.hooks ?? {})) hooks[event] = [...hooks[event] ?? [], ...groups];
    return Object.keys(hooks).length ? { ...settings, hooks } : others;
  },
  // Settings that cannot be read are no reason to be silent.
  foreign: (folder, env) => [userSettings(env), ...['settings.json', 'settings.local.json'].map(name => path.join(env.CLAUDE_PROJECT_DIR ?? folder, '.claude', name))]
    .some(file => { try { return guard.look(JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''))).foreign; } catch { return false; } }),
  read(text) {
    const e = JSON.parse(text.replace(/^\uFEFF/, '')), kinds = { SessionStart: e.source === 'resume' && 'back', UserPromptSubmit: 'begin', PostToolUse: 'work', Stop: 'end', StopFailure: e.error === 'rate_limit' && 'cut', SessionEnd: 'over' };
    const kind = Object.hasOwn(kinds, e.hook_event_name) && kinds[e.hook_event_name];
    return kind && !e.agent_id ? { kind, session: String(e.session_id), folder: e.cwd, record: e.transcript_path } : null; // A subagent is a part of its session.
  },
  // R4-67. The record is one JSON object per line, and it can be very long: the end is enough, and more of it only if nothing stands there.
  size(record) {
    let file; try { file = fs.openSync(record, 'r'); } catch { return null; }
    try {
      const { size } = fs.fstatSync(file);
      for (let part = 128 * 1024; ; part *= 4) {
        const length = Math.min(size, part), bytes = Buffer.alloc(length); fs.readSync(file, bytes, 0, length, size - length);
        const lines = bytes.toString('utf8').split('\n');
        for (let i = lines.length - 1; i >= 0; i--) {
          if (!/"usage"|"compact_boundary"|\[Request interrupted by user/.test(lines[i])) continue;
          const [e] = events(lines[i]); // A line that is cut off gives nothing.
          if (!e || e.isSidechain) continue;
          if (e.type === 'system' && e.subtype === 'compact_boundary') return null; // The next answer tells the new size.
          if (e.type === 'user' && [e.message?.content].flat().some(c => (c?.text ?? c)?.startsWith?.('[Request interrupted by user'))) return null; // The person stopped the turn, and no event tells it.
          const u = e.type === 'assistant' && e.message?.usage, sum = u ? [u.input_tokens, u.cache_read_input_tokens, u.cache_creation_input_tokens].reduce((n, x) => n + (x ?? 0), 0) : 0;
          if (sum) return e.message.stop_reason === 'end_turn' ? null : sum; // A notice of the program itself has the sum 0.
        }
        if (length === size || part >= 8 * 1024 * 1024) return null;
      }
    } catch { return null; } finally { fs.closeSync(file); }
  },
  // Only the desktop app gives this tool to a session. Its other way, a handoff or "fork", copies the whole conversation.
  successor: 'Start ONE new session with the tool mcp__ccd_session__start_session (ToolSearch loads it): initiation "user_asked", context "fresh", use_worktree false (leave that out if it is refused), a title, and the goal with its limits as background. Never use hand_off_to_session or the context "fork" for this: both copy this whole conversation.',
};

module.exports = { session, input, heard, conversation, sessions, forbid, settingsBans, secretPlaces, toolServers, result, usageQuery, usage, signIn, follower, startSkillFolder, early, guard };
