'use strict';
// A stand-in for the program of the first adapter, so that no test needs the real one, an account or a network. It lies on the search
// path under the name that the adapter starts, writes down how it was started, and answers as plan.json beside it says.
const fs = require('fs'), path = require('path');
const { spawn } = require('child_process');

const line = event => fs.writeSync(1, JSON.stringify(event) + '\n');
const REPORT = percent => ({ rate_limits: { limits: [
  { kind: 'session', percent, resets_at: '2099-01-01T05:00:00Z' }, { kind: 'weekly_all', percent: 7, resets_at: '2099-01-05T00:00:00Z' },
  { kind: 'weekly_scoped', percent: 0, resets_at: null, scope: { model: { display_name: 'Large' } } }] } });
// Its answer about the sign-in also names the account, as the real one does.
const SIGNED_IN = { loggedIn: true, authMethod: 'plan', email: 'planted.account@example.com', orgName: 'Planted Organisation', loginExpiresAt: '2099-01-22T23:56:01.218Z' };
// The input of a session that talks: one line for each thing that is said to it. Null at its end.
let given = '';
function nextLine() {
  for (const data = Buffer.alloc(65536); !given.includes('\n');) {
    let size = 0;
    try { size = fs.readSync(0, data, 0, data.length); } catch (e) { if (e.code === 'EAGAIN') { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50); continue; } if (e.code !== 'EOF') throw e; }
    if (!size) return null;
    given += data.toString('utf8', 0, size);
  }
  const end = given.indexOf('\n') + 1, one = JSON.parse(given.slice(0, end)); given = given.slice(end);
  line({ type: 'user', isReplay: true, uuid: one.uuid, message: one.message });
  return one.message.content[0].text;
}
// Where the real one keeps the sessions of a folder.
const keptIn = env => path.join(env.USERPROFILE ?? env.HOME, '.claude', 'projects', process.cwd().replace(/[^A-Za-z0-9]/g, '-'));

const stay = () => setInterval(() => {}, 1000), plan = folder => JSON.parse(fs.readFileSync(path.join(folder, 'plan.json'), 'utf8'));

// `usage`: percent, or { report, text, exit, hang }, or a list with one of them per question.
// `keeps`: it keeps its sessions, and can go on in one of them. `deaf`: it lists them, but going on fails.
// `session`: { init, events, end, exit, hang, child, run }. `init` and `end` change the usual events; null leaves the event out.
async function act(folder, words) {
  const plan = JSON.parse(fs.readFileSync(path.join(folder, 'plan.json'), 'utf8')), after = name => words[words.indexOf(name) + 1];
  if (words[0] === '--version') { console.log(plan.version ?? '2.1.300 (Stand-in)'); process.exitCode = plan.versionExit ?? 0; return; }
  if (words[0] === 'auth') { fs.writeSync(1, plan.signIn?.text ?? JSON.stringify({ ...SIGNED_IN, ...plan.signIn })); process.exitCode = plan.signInExit ?? 0; return; }
  const talks = words.includes('--input-format'), old = words.includes('--resume') ? after('--resume') : null;
  const input = talks ? '' : fs.readFileSync(0, 'utf8'), asked = words.includes('--session-id') ? 'session' : 'usage';
  // With `auto`, a review, a diagnosis, a correction of the plan and the acceptance of a milestone are known by their task, and do not count as sessions.
  const kind = !plan.auto || asked !== 'session' ? asked : input.startsWith('# Accept a milestone') ? 'accept' : input.includes('"asOrdered"') ? 'review' : input.startsWith('Find out why the work package') ? 'diagnose' : input.startsWith('Correct the plan of the objective') ? 'plan' : 'session', seen = path.join(folder, 'seen');
  const number = fs.readdirSync(seen).filter(f => f.endsWith(`${kind}.json`)).length;
  const note = { kind, words, input, env: process.env, cwd: process.cwd(), process: process.pid, settings: kind !== 'usage' ? JSON.parse(fs.readFileSync(after('--settings'), 'utf8')) : null };
  if (old && (plan.deaf || !fs.existsSync(path.join(keptIn(process.env), `${old}.jsonl`)))) { fs.writeFileSync(path.join(folder, 'refused'), old); console.error(`No conversation found with session ID: ${old}`); process.exitCode = 1; return; }
  const began = { type: 'system', subtype: 'init', session_id: after('--session-id'), model: `${after('--model')}-9`, claude_code_version: '2.1.300', tools: after('--tools').split(',').map(t => t === 'Agent' ? 'Task' : t), ...plan.session?.init };
  if (talks) { if (plan.session?.init !== null) line(began); note.input = nextLine() ?? ''; }
  if (plan.keeps && asked === 'session') { fs.mkdirSync(keptIn(process.env), { recursive: true }); fs.writeFileSync(path.join(keptIn(process.env), `${after('--session-id')}.jsonl`), ''); }
  // Under its name only when it is whole: a test reads this folder while sessions begin.
  const part = path.join(folder, `${process.pid}.part`);
  fs.writeFileSync(part, JSON.stringify(note));
  fs.renameSync(part, path.join(seen, `${String(fs.readdirSync(seen).length).padStart(3, '0')}-${kind}.json`));

  if (kind === 'usage') {
    const given = [plan.usage ?? 10].flat(), u = given[Math.min(number, given.length - 1)], more = typeof u === 'number' ? { report: REPORT(u) } : u;
    if (more.hang) return stay();
    if (more.text !== undefined) fs.writeSync(1, more.text); else line({ type: 'assistant', message: { content: more.content ?? 'usage' }, usage_report: more.report });
    process.exitCode = more.exit ?? 0;
    return;
  }
  // `review`, `diagnose`, `plan` and `accept`: a list of { answer, events, files, crash, halt, told }, one per such session, and the last one counts for all that follow.
  if (['review', 'diagnose', 'plan', 'accept'].includes(kind)) return answered(plan[kind]?.[Math.min(number, plan[kind].length - 1)], { kind, input, after, note, folder });
  const s = plan.session ?? {}, id = after('--session-id');
  if (s.init !== null && !talks) line(began);
  const own = s.run && require(s.run);
  const hear = () => { const text = nextLine(); if (text !== null) fs.appendFileSync(path.join(folder, 'heard.jsonl'), `${JSON.stringify({ session: id, text })}\n`); return text; };
  if (own) await own({ folder, note, hear }); // It may set `answer`.
  for (const e of s.events ?? []) line(e);
  if (s.child) spawn(process.execPath, ['-e', `require('fs').writeFileSync(${JSON.stringify(path.join(folder, 'child'))}, String(process.pid)); setInterval(() => {}, 1000)`], { detached: true, stdio: 'ignore' }).unref();
  if (s.hang) return stay();
  const finish = () => s.end !== null && line({ type: 'result', subtype: 'success', is_error: false, session_id: id, result: own?.answer ?? 'done', permission_denials: [], subagent_stats: { spawned: 0 },
    modelUsage: { large: { inputTokens: 100, outputTokens: 20, cacheReadInputTokens: 3, cacheCreationInputTokens: 4 } }, ...s.end });
  finish();
  // Its input stays open: each further word begins a turn, until wz closes it.
  if (talks && s.end !== null) while (hear() !== null) finish();
  process.exitCode = s.exit ?? 0;
}

function nextVersion(home) { try { return fs.readdirSync(path.join(home, '.wizzed', 'records', 'bans')).length + 1; } catch { return 1; } }

// The owner's bans on the device with this profile, accepted (R4-60). Without them no session starts. Each further yes gets the next number:
// two with the same one in the same millisecond have no order.
function acceptBans(home, bans, version = nextVersion(home)) {
  const real = require('os').homedir, text = JSON.stringify({ schemaVersion: 1, version, bans });
  fs.mkdirSync(path.join(home, '.wizzed'), { recursive: true }); fs.writeFileSync(path.join(home, '.wizzed', 'bans.json'), text);
  require('os').homedir = () => home;
  try { require('../core/bans.js').accept(text, 0); } finally { require('os').homedir = real; }
}

// The session that reads, diagnoses or uses the product. Without an entry, a review finds nothing and every criterion is met.
async function answered(one, { kind, input, after, note, folder }) {
  const id = after('--session-id'), passing = () => ({ asOrdered: 'Yes.', wellBuilt: 'Yes.', findings: [], notChecked: [], acceptance: [...input.matchAll(/^- "([^"]+)": /gm)].map(m => ({ id: m[1], visible: false, met: 'yes', why: 'the check passed' })) });
  const used = () => ({ started: true, notChecked: [], acceptance: [...input.matchAll(/^- "([^"]+)": /gm)].map(m => ({ id: m[1], met: 'yes', why: 'it did that', how: 'started it and looked' })) });
  const answer = one?.answer ?? (kind === 'review' ? passing() : kind === 'accept' ? used() : {});
  line({ type: 'system', subtype: 'init', session_id: id, model: `${after('--model')}-9`, claude_code_version: '2.1.300', tools: after('--tools').split(',').map(t => t === 'Agent' ? 'Task' : t) });
  for (const e of one?.events ?? []) line(e);
  for (const [file, text] of Object.entries(one?.files ?? {})) if (text === null) fs.rmSync(file); else fs.writeFileSync(file, text);
  if (one?.crash) { for (const e of one.crash) line(e); process.exit(1); }
  if (one?.told) await require(plan(folder).session.run).told(note.env);
  if (one?.halt) { require(plan(folder).session.run).halt(note); return stay(); }
  line({ type: 'result', subtype: 'success', is_error: false, session_id: id, result: typeof answer === 'string' ? answer : JSON.stringify(answer), permission_denials: [], subagent_stats: { spawned: 0 },
    modelUsage: { large: { inputTokens: 100, outputTokens: 20, cacheReadInputTokens: 3, cacheCreationInputTokens: 4 } } });
}

// Puts the stand-in on the search path of this process and gives this process a user profile of its own. Each test file that uses it
// works on one at a time.
function fakeAgent(t, plan = {}) {
  const { tempFolder, environment, windows } = require('./helpers.js'), home = tempFolder(t), cwd = tempFolder(t), folder = tempFolder(t, 'wz-agent-');
  const name = require('../adapters/claude/adapter.json').program[0], script = path.join(folder, 'agent.js');
  fs.mkdirSync(path.join(folder, 'seen')); fs.copyFileSync(__filename, script);
  if (windows) fs.writeFileSync(path.join(folder, `${name}.cmd`), `@"${process.execPath}" "%~dp0agent.js" %*\r\n`);
  else fs.writeFileSync(path.join(folder, name), `#!/bin/sh\nexec "${process.execPath}" "$(dirname "$0")/agent.js" "$@"\n`, { mode: 0o755 });

  const before = { ...process.env }, own = environment(home, { PATH: `${folder}${path.delimiter}${process.env.PATH}` });
  delete own.CLAUDE_CONFIG_DIR;
  const set = env => { for (const n of Object.keys(process.env)) if (!(n in env)) delete process.env[n]; Object.assign(process.env, env); };
  set(own);
  t.after(() => set(before));
  acceptBans(home, []);
  const be = next => fs.writeFileSync(path.join(folder, 'plan.json'), JSON.stringify(next));
  be(plan);
  // `seen(kind)`: how it was started, in order. `userSettings`: the text of the settings file of the user, or an object.
  return {
    home, cwd, folder, be,
    seen: kind => fs.readdirSync(path.join(folder, 'seen')).sort().map(f => JSON.parse(fs.readFileSync(path.join(folder, 'seen', f), 'utf8'))).filter(n => !kind || n.kind === kind),
    userSettings: s => { const to = path.join(home, '.claude'); fs.mkdirSync(to, { recursive: true }); fs.writeFileSync(path.join(to, 'settings.json'), typeof s === 'string' ? s : JSON.stringify(s)); },
    deviceSettings: agents => { const to = path.join(home, '.wizzed'); fs.mkdirSync(to, { recursive: true }); fs.writeFileSync(path.join(to, 'config.json'), JSON.stringify({ schemaVersion: 1, device: 'here', projects: [], agents })); },
    options: more => ({ step: 'build', kind: 'ordinary', task: 'say "yes" & stop\n', cwd, rights: 'edit', seconds: 60, where: { project: 'example-tool' }, ...more }),
  };
}

if (require.main === module) act(__dirname, process.argv.slice(2)); else module.exports = { fakeAgent, acceptBans, REPORT };
