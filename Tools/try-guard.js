'use strict';
// Tries the usage guard (R4-59, R4-67) with the real program of the first agent. Only that program is real: a small server on this computer
// answers in place of the model, by fixed rules, and a stand-in tells the usage. The profile is a temporary one, the key is invented, and
// no plan is used. A temporary profile is no locked box: the program runs with the rights of the person who starts this.
//   node Tools/try-guard.js <during|cut|full> --program <the program itself> --record <file>
// during: the limit is reached while a turn runs. cut: the service refuses in the middle of a turn.
// full: the context grows past both sizes while a turn runs. Less than two minutes each.
const fs = require('fs'), http = require('http'), path = require('path');
const { spawn, spawnSync } = require('child_process');
const { parseArgs } = require('util');
const { windows, tempFolder } = require('../test/helpers.js');
const { fakeAgent, REPORT } = require('../test/fake-agent.js');
const { maker, release, install } = require('../test/sample-release.js');

const SECOND = 1000, RESET = 40 * SECOND, STEPS = 15, LONGEST = 120 * SECOND;
const SAVE = 'Save the state of your work now', GO = 'Go on with the work now', NOTE = 'Then carry on here', HANDOVER = 'Hand over the work to a new session';
const pause = ms => new Promise(r => setTimeout(r, ms));

// --- The stand-in for the model. It decides only from what the program sends, as a model would.
const textOf = c => typeof c === 'string' ? c : (c ?? []).map(b => b.text ?? '').join('');
const partsOf = messages => messages.flatMap(m => typeof m.content === 'string' ? [{ role: m.role, text: m.content }]
  : m.content.map(b => b.type === 'tool_result' ? { result: textOf(b.content).trim() } : { role: m.role, text: b.text ?? '' }));
function decide(messages) {
  const parts = partsOf(messages), last = word => parts.findLastIndex(p => p.role && p.role !== 'assistant' && p.text.includes(word));
  const save = last(SAVE), go = last(GO), hand = last(HANDOVER), done = (word, from) => parts.slice(from).some(p => p.result === word);
  if (go > save) return done('went on', go) ? { text: 'I went on and finished.', wentOn: true } : { run: 'sleep 4; echo went on' };
  if (save >= 0) return done('saved', save) ? { text: 'The state is saved.' } : { run: 'echo saved' };
  if (hand >= 0) return done('handed over', hand) ? { text: 'The work is handed over.', handed: true } : { run: 'echo handed over' };
  const steps = parts.filter(p => /^step \d+$/.test(p.result ?? '')).length;
  return steps >= STEPS ? { text: 'All steps are done, and no word to stop came.' } : { run: `sleep 2; echo step ${steps + 1}` };
}
function stream(res, model, { text, run }, size = 10) {
  const send = (type, data) => res.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`), id = `${Date.now()}${Math.random().toString(36).slice(2, 8)}`;
  res.writeHead(200, { 'content-type': 'text/event-stream' });
  send('message_start', { message: { id: `msg_${id}`, type: 'message', role: 'assistant', model, content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 10, cache_read_input_tokens: size - 10, cache_creation_input_tokens: 0, output_tokens: 1 } } });
  send('content_block_start', { index: 0, content_block: run ? { type: 'tool_use', id: `toolu_${id}`, name: 'Bash', input: {} } : { type: 'text', text: '' } });
  send('content_block_delta', { index: 0, delta: run ? { type: 'input_json_delta', partial_json: JSON.stringify({ command: run, description: 'One step' }) } : { type: 'text_delta', text } });
  send('content_block_stop', { index: 0 });
  send('message_delta', { delta: { stop_reason: run ? 'tool_use' : 'end_turn', stop_sequence: null }, usage: { output_tokens: 10 } });
  send('message_stop', {});
  res.end();
}

async function main() {
  const { values: v, positionals: [kind] } = parseArgs({ allowPositionals: true, options: { program: { type: 'string' }, record: { type: 'string' } } });
  if (!['during', 'cut', 'full'].includes(kind) || !v.program || !v.record) throw new Error('usage: node Tools/try-guard.js <during|cut|full> --program <the program itself> --record <file>');
  const program = fs.realpathSync(v.program), record = path.resolve(v.record), ends = [], t = { after: f => ends.push(f) }, log = [], children = [];
  let start = Date.now();
  const note = (who, what, more, at = Date.now()) => log.push({ at, who, what, ...more });
  let session;
  try {
    const agent = fakeAgent(t, { usage: 10 }), { home, cwd } = agent, tools = tempFolder(t, 'wz-notes-');

    // Beside the entry of the guard: hooks that only write down each event with its time.
    const notes = path.join(tools, 'events.txt'), script = path.join(tools, 'note.js');
    fs.writeFileSync(notes, '');
    fs.writeFileSync(script, `const e = JSON.parse(require('fs').readFileSync(0, 'utf8')); require('fs').appendFileSync(${JSON.stringify(notes)}, JSON.stringify({ at: Date.now(), event: e.hook_event_name, source: e.source, error: e.error, prompt: e.prompt?.slice(0, 80), command: e.tool_input?.command }) + '\\n');`);
    const own = [{ hooks: [{ type: 'command', command: `"${process.execPath.replaceAll('\\', '/')}" "${script.replaceAll('\\', '/')}"` }] }];
    agent.userSettings({ hooks: Object.fromEntries(['SessionStart', 'UserPromptSubmit', 'PostToolUse', 'Stop', 'StopFailure', 'SessionEnd'].map(e => [e, own])) });
    const placed = await install(release(t, await maker(t)), home);
    if (placed.value?.data.guards[0]?.state !== 'placed') throw new Error(`the guard was not placed: ${placed.stdout}${placed.stderr}`);

    let reset = null, refused = false;
    const sessions = path.join(home, '.wizzed', 'state', 'guard', 'claude', 'sessions'), told = new Set();
    const known = when => {
      let all = []; try { all = fs.readdirSync(sessions).map(f => JSON.parse(fs.readFileSync(path.join(sessions, f), 'utf8'))); } catch { /* None: the record shows it. */ }
      note('guard', `knows ${when}`, { all }); for (const k of all) if (k.process) children.push(k.process.pid);
    };
    const use = (percent, at) => { const r = REPORT(percent); r.rate_limits.limits[0].resets_at = at ? new Date(at).toISOString() : null; agent.be({ usage: { report: r } }); note('trial', `the usage is now ${percent} %`, at && { reset: new Date(at).toISOString() }); };
    const limit = percent => { reset = Date.now() + RESET; use(percent, reset); setTimeout(() => use(2, Date.now() + 5 * 3600 * SECOND), RESET).unref(); };

    const server = http.createServer(async (req, res) => {
      let body = ''; for await (const d of req) body += d;
      const url = new URL(req.url, 'http://x').pathname, asked = body ? JSON.parse(body) : {};
      if (req.method !== 'POST' || url !== '/v1/messages') { note('model', `${req.method} ${url}: not offered`); return res.writeHead(404, { 'content-type': 'application/json' }).end('{"type":"error","error":{"type":"not_found_error","message":"not offered"}}'); }
      if (!asked.tools?.length) { note('model', 'a request without tools'); return stream(res, asked.model, { text: 'A trial' }); }
      for (const p of partsOf(asked.messages)) if (p.role && p.role !== 'assistant' && [SAVE, GO, NOTE, HANDOVER].some(w => p.text.includes(w)) && !told.has(p.text)) { told.add(p.text); note('model', `reads for the first time, as "${p.role}"`, { text: p.text }); }
      const answer = decide(asked.messages), newest = partsOf(asked.messages).slice(-4).map(p => p.result !== undefined ? `result: ${p.result.slice(0, 60)}` : `${p.role}: ${p.text.slice(0, 160)}`);
      if (answer.wentOn || answer.handed) known('while the woken turn runs');
      // The invented size of the context: small, past the first size from step 3, past the second from step 7.
      const step = +(answer.run?.match(/step (\d+)$/)?.[1] ?? 99), size = kind !== 'full' || step < 3 ? 1000 : step < 7 ? 170_000 : 280_000;
      if (kind === 'cut' && !refused && answer.run?.endsWith('step 4')) { refused = true; limit(100); }
      if (refused && Date.now() < reset) { note('model', 'refused with 429', { newest }); return res.writeHead(429, { 'content-type': 'application/json' }).end('{"type":"error","error":{"type":"rate_limit_error","message":"This is the limit of the trial"}}'); }
      note('model', answer.run ? `answers: run "${answer.run}"` : `answers: "${answer.text}"`, { size: kind === 'full' ? size : undefined, newest });
      stream(res, asked.model, answer, size);
    });
    await new Promise(r => server.listen(0, '127.0.0.1', r));
    t.after(() => { server.closeAllConnections(); return new Promise(r => server.close(r)); });

    // An environment of nothing but what is needed. The stand-in for the usage comes first on the search path.
    const keep = ['SystemRoot', 'SystemDrive', 'windir', 'ComSpec', 'PATHEXT', 'ProgramFiles', 'ProgramData', 'NUMBER_OF_PROCESSORS', 'PROCESSOR_ARCHITECTURE', 'PATH', 'Path', 'LANG'], temp = path.join(home, 'temp');
    fs.mkdirSync(temp);
    const env = { ...Object.fromEntries(keep.filter(n => process.env[n] !== undefined).map(n => [n, process.env[n]])), HOME: home, USERPROFILE: home, APPDATA: path.join(home, 'AppData', 'Roaming'), LOCALAPPDATA: path.join(home, 'AppData', 'Local'), TEMP: temp, TMP: temp, TMPDIR: temp,
      ANTHROPIC_BASE_URL: `http://127.0.0.1:${server.address().port}`, ANTHROPIC_API_KEY: 'invented-for-the-trial', CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1', DISABLE_AUTOUPDATER: '1', CLAUDE_CODE_MAX_RETRIES: '0', DISABLE_AUTO_COMPACT: '1' };
    note('trial', `version ${spawnSync(program, ['--version'], { env, cwd, encoding: 'utf8', windowsHide: true }).stdout.trim()}, ${process.platform}`);

    start = Date.now();
    if (kind === 'during') limit(93);
    session = spawn(program, ['-p', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose', '--strict-mcp-config', '--tools', 'Bash', '--allowedTools', 'Bash(echo *)', 'Bash(sleep *)'], { cwd, env, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
    children.push(session.pid);
    const closed = new Promise(r => session.on('close', code => { note('session', `ended with ${code}`); r(); }));
    let rest = '', finished = null, errors = '';
    session.stderr.setEncoding('utf8').on('data', d => { errors += d; });
    session.stdout.setEncoding('utf8').on('data', d => {
      const lines = (rest + d).split('\n'); rest = lines.pop();
      for (const l of lines.filter(Boolean)) {
        let e; try { e = JSON.parse(l); } catch { note('session', l.slice(0, 200)); continue; }
        if (e.type === 'result') { note('session', `end of a turn: ${e.subtype}, error ${e.is_error}`, { text: String(e.result).slice(0, 160) }); if (/I went on|handed over/.test(e.result)) finished = Date.now(); }
        else if (e.type === 'system') note('session', `system ${e.subtype}`, e.subtype === 'init' ? { version: e.claude_code_version, tools: e.tools, key: e.apiKeySource } : {});
      }
    });
    note('person', 'types the only message of this session');
    session.stdin.on('error', () => {}).write(JSON.stringify({ type: 'user', message: { role: 'user', content: 'Work through the steps, one after the other.' } }) + '\n');

    const until = Date.now() + LONGEST;
    while (Date.now() < until && session.exitCode === null && !(finished && Date.now() - finished > 5 * SECOND)) await pause(250);
    known('before the end');
    note('trial', 'closes the session');
    session.stdin.end();
    await Promise.race([closed, pause(20 * SECOND)]);
    await pause(5 * SECOND); // The guard looks every two seconds.
    if (errors) note('session', 'said on its error output', { text: errors.slice(0, 2000) });
    for (const l of fs.readFileSync(notes, 'utf8').split('\n').filter(Boolean)) { const { at, event, ...more } = JSON.parse(l); note('event', event, more, at); }
    for (const f of fs.readdirSync(path.join(agent.folder, 'seen'))) note('guard', 'asks for the usage', {}, fs.statSync(path.join(agent.folder, 'seen', f)).mtimeMs);
  } catch (e) { note('trial', 'failed', { text: e.stack }); process.exitCode = 1; } finally {
    // Only what this trial started, by its number.
    const alive = children.filter(pid => { try { process.kill(pid, 0); return true; } catch { return false; } });
    note('trial', alive.length ? `stops what is still running: ${alive.join(', ')}` : 'nothing of the trial is running any more');
    for (const pid of alive) if (windows) spawnSync('taskkill', ['/PID', String(pid), '/T', '/F'], { windowsHide: true }); else try { process.kill(pid, 'SIGKILL'); } catch { /* It ended just now. */ }
    log.sort((a, b) => a.at - b.at);
    const lines = log.map(({ at, who, what, ...more }) => `${((at - start) / 1000).toFixed(1).padStart(7)} s  ${who.padEnd(8)}${what}${Object.values(more).some(x => x !== undefined) ? `  ${JSON.stringify(more)}` : ''}`);
    fs.writeFileSync(record, `${kind}, second 0 = ${new Date(start).toISOString()}\n${lines.join('\n')}\n`);
    for (const f of ends) try { await f(); } catch (e) { console.error(e.message); }
    console.log(`written: ${record}`);
  }
}
main().catch(e => { console.error(e.message); process.exitCode = 1; });
