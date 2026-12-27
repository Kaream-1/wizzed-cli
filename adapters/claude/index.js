'use strict';
// Claude Code: translates start, permission, usage and result between wz and the program. It decides nothing (Architecture, section 2).
// Read in the maker's documentation (code.claude.com/docs: headless, permissions, env-vars, agent-sdk/typescript) and tried with version 2.1.356.
const fs = require('fs'), os = require('os'), path = require('path');
const manifest = require('./adapter.json');

// Its output is one JSON object per line. The last line of a session that was stopped can be cut off.
const events = text => text.split('\n').flatMap(line => { try { const e = JSON.parse(line); return e && typeof e === 'object' ? [e] : []; } catch { return []; } });

// --- Permission. The settings of the user are not loaded: their hooks, memory and permissions would steer the session.
// What the user forbids there stays forbidden all the same. A file that cannot be read stops the start: something could be missing.
function userRefusals(env) {
  const file = path.join(env.CLAUDE_CONFIG_DIR ?? path.join(env.USERPROFILE ?? env.HOME ?? os.homedir(), '.claude'), 'settings.json');
  let text;
  try { text = fs.readFileSync(file, 'utf8'); } catch (e) { if (e.code === 'ENOENT') return []; throw e; }
  const deny = JSON.parse(text.replace(/^\uFEFF/, '')).permissions?.deny ?? [];
  if (!Array.isArray(deny) || deny.some(rule => typeof rule !== 'string')) throw new Error('permissions.deny is not a list of texts');
  return deny;
}
const refusalOf = words => ['Bash', 'PowerShell'].flatMap(tool => [`${tool}(${words.join(' ')})`, `${tool}(${words.join(' ')} *)`]);

// What starts one session: { words, files }. The task is given over standard input, so no shell ever reads it.
// `folders`: more places that it may read. `rights` is "read" or "edit", `refuse` a list of commands as word lists; `folder` is the session's own and gets `files`.
function session({ rights, refuse = [], folders = [], model, sessionId, folder, env }) {
  const file = path.join(folder, 'settings.json');
  const settings = { autoMemoryEnabled: false, permissions: { deny: [...new Set([...userRefusals(env), ...refuse.flatMap(refusalOf)])], disableBypassPermissionsMode: 'disable' } };
  return {
    words: [...manifest.program, ...manifest.headless, ...{ read: manifest.readOnly, edit: manifest.editing }[rights], '--model', model, '--session-id', sessionId, '--settings', file, ...folders.flatMap(f => ['--add-dir', f])],
    files: { [file]: JSON.stringify(settings, null, 1) },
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
  const allowed = [...toolsOf({ read: manifest.readOnly, edit: manifest.editing }[rights]), ...ALWAYS], more = (init.tools ?? ['no list of tools']).filter(t => !allowed.includes(t));
  if (more.length) return is('failed', `the session had more rights than it was given: ${more.join(', ')}`);
  const rejected = all.some(e => e.type === 'rate_limit_event' && e.rate_limit_info?.status === 'rejected');
  if (!end) return rejected ? is('limit', 'the limit of the plan is reached') : is('unavailable', 'the session ended without a result');
  if (end.subtype === 'success' && end.is_error === false) return is('finished');
  if (rejected || end.api_error_status === 429) return is('limit', 'the limit of the plan is reached');
  return is('failed', [end.subtype, end.api_error_status].filter(x => x && x !== 'success').join(' ') || 'the program reports an error');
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

module.exports = { session, result, usageQuery, usage };
