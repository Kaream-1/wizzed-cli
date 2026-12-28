'use strict';
// What the tests of failures and stops have in common (Spec 02, section 4).
const BROKEN = "process.exit(require('fs').readdirSync('.').some(f => f.startsWith('broken-')) ? 1 : 0)";
// What the agent reports when it runs a command: the call, and what the command printed.
const shell = (command, output) => [{ type: 'assistant', message: { content: [{ type: 'tool_use', id: command, name: 'Bash', input: { command } }] } }, { type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: command, content: output }] } }];
const CAUSE = { path: 'wizzed.json', line: 1, cause: 'The file broken-1 lies in the project', command: 'ls broken-1', evidence: 'broken-1', approach: 'Remove broken-1', planFault: false };
// The entry of one diagnose session. `more` changes the answer, `ran` what it ran.
const diagnosis = (more = {}, ran = shell(CAUSE.command, 'broken-1\n')) => ({ answer: { ...CAUSE, ...more }, events: ran });
const LIMIT = { type: 'rate_limit_event', rate_limit_info: { status: 'rejected' } };
const SERVICE = { type: 'result', subtype: 'success', is_error: true, api_error_status: 529, result: 'API Error: overloaded' };
// What a run ended with, and how many sessions of each kind there were.
const codes = r => [r.exitCode, r.errors.map(e => e.code)], counted = p => ['session', 'review', 'diagnose'].map(k => p.agent.seen(k).length);
const failures = async (p, name) => (await p.entries(name)).filter(e => e.key.startsWith('failure@')).map(e => [e.result.class, e.result.next ?? (e.result.diagnosis ? 'diagnosis' : 'none')].join(' '));
module.exports = { BROKEN, shell, CAUSE, diagnosis, LIMIT, SERVICE, codes, counted, failures };
