'use strict';
// R4-59: the usage guard comes with the installation. Near a limit a session saves its state, and after the reset it goes on by itself.
const test = require('node:test'), assert = require('assert');
const fs = require('fs'), path = require('path');
const { spawn } = require('child_process');
const { root, windows, tempFolder, git, wz } = require('./helpers.js');
const { fakeAgent, REPORT } = require('./fake-agent.js');
const { maker, release, install, shell, bin } = require('./sample-release.js');
const adapters = require('../core/adapters.js');
const { guard } = require('../core/guard.js');
const placing = require('../core/guard-place.js');

const MINUTE = 60_000, HOUR = 60 * MINUTE, claude = adapters.get('claude'), entry = JSON.parse(fs.readFileSync(path.join(root, 'adapters', 'claude', 'guard.json'), 'utf8'));
const settingsFile = home => path.join(home, '.claude', 'settings.json');
const iso = at => new Date(at).toISOString();
const ok = (five, resetsAt, week = 7, weekReset = null, more = []) => ({ status: 'ok', windows: [{ windowKey: 'five-hour', usedPercent: five, resetsAt }, { windowKey: 'weekly', usedPercent: week, resetsAt: weekReset }, ...more] });
const unreadable = { status: 'unavailable', reason: 'no network', windows: [] };

// --- The guard alone, on a clock that runs fast. `usage(at)`: the answer at this time. `plan`: [[minutes after the start, what happens then]].
function world(t, usage) {
  fakeAgent(t); // Its profile is the home of this process.
  const start = Date.now(), w = { at: start, asked: [], plan: [], minutes: () => Math.round((w.at - start) / MINUTE) };
  const outside = {
    now: () => w.at,
    read: async () => { w.asked.push(w.minutes()); return usage(w.at - start, start); },
    pause: async () => {
      w.at += MINUTE; if (w.minutes() > 9 * 24 * 60) throw new Error('no end after nine days');
      while (w.plan.length && w.minutes() >= w.plan[0][0]) await w.plan.shift()[1]();
    },
  };
  w.event = (kind, session = 's1', record) => guard(claude, { kind, session, folder: root, record }, outside);
  w.marked = () => { try { return fs.readdirSync(path.join(process.env.HOME, '.wizzed', 'state', 'guard', 'claude', 'unwatched')); } catch { return null; } };
  return w;
}

test('T4-59 at the limit the session saves, after the reset it goes on, and then it is watched again', async t => {
  let reset; const w = world(t, (at, start) => { reset = start + 3 * HOUR; return at < 40 * MINUTE ? ok(80, iso(reset)) : at < 3 * HOUR ? ok(92, iso(reset)) : ok(1, iso(start + 8 * HOUR)); });
  const save = await w.event('begin');
  assert.match(save, /5-hour window of the plan is used to 92 %/); assert.match(save, /do not ask/i); assert.ok(w.minutes() >= 40 && w.minutes() < 50, `${w.minutes()}`);
  assert.deepEqual(w.marked(), ['s1']);
  // What came by the wake-up is told once: a tool call brings the next process, which keeps silent.
  w.plan = [[w.minutes() + 3, () => w.event('end')]];
  const go = await w.event('work');
  assert.match(go, /the plan has room again/); assert.equal(w.minutes(), 180); assert.deepEqual(w.marked(), ['s1']);
  w.plan = [[190, () => w.event('end')]];
  assert.equal(await w.event('work'), null); assert.equal(w.marked(), null);
  assert.equal(await w.event('end'), null);
  assert.ok(w.asked.length < 16, `${w.asked}`);
});

test('T4-59 the weekly window, and a session that the limit cut off', async t => {
  const week = world(t, (at, start) => at < 50 * HOUR ? ok(10, iso(start + HOUR), 96, iso(start + 50 * HOUR)) : ok(0, null, 1));
  assert.match(await week.event('begin'), /weekly window of the plan is used to 96 %/);
  assert.match(await week.event('end'), /room again/); assert.equal(week.minutes(), 50 * 60);

  // Cut off before anything was saved. Also a window of one model counts then, and a refusal without any full window.
  const model = world(t, (at, start) => at < 2 * HOUR ? ok(10, null, 7, null, [{ windowKey: 'weekly_scoped:Large', usedPercent: 100, resetsAt: iso(start + 2 * HOUR) }]) : ok(10, null));
  assert.match(await model.event('cut'), /room again/); assert.equal(model.minutes(), 120);
  const short = world(t, () => ok(10, null));
  assert.match(await short.event('cut'), /room again/); assert.ok(short.minutes() >= 30 && short.minutes() < 35);
});

test('T4-59 a reset that is missing or wrong, limits that cannot be read, another account', async t => {
  const goes = async (usage, least, most, words = /room again/) => {
    const w = world(t, usage);
    assert.match(await w.event('begin'), /Save the state/);
    const go = await w.event('end'); assert.match(go, words); assert.ok(w.minutes() >= least && w.minutes() <= most, `${w.minutes()}`);
  };
  const first = later => { let n = 0; return (at, start) => n++ ? later(at, start) : ok(95, null); };
  await goes(at => ok(at < 2 * HOUR ? 95 : 3, null), 120, 150); // No time: it looks again every half hour.
  await goes((at, start) => ok(at < 2 * HOUR ? 95 : 3, iso(start + 900 * HOUR)), 120, 150); // Far too late.
  await goes((at, start) => ok(at < 2 * HOUR ? 95 : 3, iso(start + HOUR)), 120, 126); // Too early: still full, so it looks every few minutes.
  await goes(first(() => unreadable), 330, 340, /cannot be read/); // The length of the window and half an hour.
  await goes(at => at < 29 * MINUTE ? ok(95, iso(Date.now() + 4 * HOUR)) : ok(20, null), 29, 32); // Somebody else signed in.

  const blind = world(t, () => unreadable); blind.plan = [[100, () => blind.event('end')]];
  assert.equal(await blind.event('begin'), null); assert.ok(blind.asked.length <= 5);
});

test('T4-59 one process for each session, one reading for all, and none while nothing happens', async t => {
  const w = world(t, () => ok(20, null)), others = [];
  w.plan = [[1, async () => { assert.equal(await w.event('begin'), null); others.push(w.event('begin', 's2')); }], [20, () => w.event('end')], [25, () => w.event('end', 's2')]];
  assert.equal(await w.event('begin'), null); assert.deepEqual(await Promise.all(others), [null]);
  assert.deepEqual(w.asked, [0]);

  // Hours without a sign, for example after the person broke a turn off. Then a tool call brings the guard back.
  const quiet = world(t, () => ok(20, null)), record = path.join(tempFolder(t), 'record'); fs.writeFileSync(record, '');
  assert.equal(await quiet.event('begin', 's1', record), null);
  assert.ok(quiet.minutes() > 360 && quiet.minutes() < 365); assert.ok(quiet.asked.length <= 2, `${quiet.asked}`); assert.deepEqual(quiet.marked(), ['s1']);

  // The person goes on although the window is full: nobody is woken. Closed while it waits, and opened again later.
  const full = at => ok(at < 3 * HOUR ? 95 : 2, null), self = world(t, full);
  await self.event('begin'); self.plan = [[10, () => self.event('begin')], [250, () => self.event('end')]];
  assert.equal(await self.event('end'), null); assert.ok(self.minutes() >= 250);
  const closed = world(t, full);
  await closed.event('begin'); closed.plan = [[10, () => closed.event('over')]];
  assert.equal(await closed.event('end'), null); assert.equal(closed.minutes(), 10);
  assert.match(await closed.event('back'), /room again/); assert.ok(closed.minutes() >= 180);
  assert.equal(await closed.event('back', 'new'), null);
});

test('T4-59 what the agent tells, and who gets no guard', t => {
  const { folder } = fakeAgent(t), read = e => claude.guard.read(JSON.stringify({ session_id: 'a', cwd: folder, transcript_path: 'r', ...e }))?.kind;
  assert.deepEqual(['UserPromptSubmit', 'PostToolUse', 'Stop', 'SessionEnd', 'Other', 'toString'].map(n => read({ hook_event_name: n })), ['begin', 'work', 'end', 'over', undefined, undefined]);
  assert.deepEqual(['resume', 'startup', 'compact'].map(source => read({ hook_event_name: 'SessionStart', source })), ['back', undefined, undefined]);
  assert.deepEqual(['rate_limit', 'server_error'].map(error => read({ hook_event_name: 'StopFailure', error })), ['cut', undefined]);
  assert.equal(read({ hook_event_name: 'PostToolUse', agent_id: 'sub' }), undefined);
  assert.equal(claude.guard.foreign(folder, process.env), false);
  fs.mkdirSync(path.join(folder, '.claude')); fs.writeFileSync(path.join(folder, '.claude', 'settings.local.json'), JSON.stringify({ hooks: { Stop: [{ hooks: [{ type: 'command', command: 'node my-usage-guard.js' }] }] } }));
  assert.equal(claude.guard.foreign(folder, process.env), true);
});

// --- The entry in the settings
const OTHER = { model: 'x', permissions: { deny: ['Read(//**/.env)'] }, hooks: { Stop: [{ hooks: [{ type: 'command', command: 'echo mine' }] }], Notification: [] }, last: { deep: [1, 2.5, null] } };
const states = r => [...r.guards.map(g => g.state), ...r.warnings.map(w => w.code)];

test('T4-59 only our entry changes, in the form that the file has', t => {
  const { home } = fakeAgent(t), file = settingsFile(home), none = tempFolder(t), seen = () => placing.look(root, ['claude']).map(w => w.code);
  assert.deepEqual(placing.place(root), { guards: [], warnings: [] }); assert.deepEqual(fs.existsSync(path.dirname(file)), false); // The agent is not here.
  fs.mkdirSync(path.dirname(file)); assert.deepEqual(seen(), ['GUARD_MISSING']);
  assert.deepEqual(states(placing.place(root)), ['placed']); assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')), entry); assert.deepEqual(seen(), []);
  assert.deepEqual(states(placing.place(null)), ['removed']); assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')), {});

  const forms = [JSON.stringify(OTHER, null, 2) + '\n', '\uFEFF' + JSON.stringify(OTHER, null, '\t').replaceAll('\n', '\r\n'), JSON.stringify(OTHER)];
  for (const text of forms) {
    fs.writeFileSync(file, text); if (!windows) fs.chmodSync(file, 0o600);
    assert.deepEqual(states(placing.place(root)), ['placed']);
    const now = fs.readFileSync(file, 'utf8'), { hooks, ...rest } = JSON.parse(now.replace(/^\uFEFF/, '')), { hooks: own, ...others } = OTHER;
    assert.deepEqual(rest, others); assert.deepEqual(hooks.Stop, [...own.Stop, ...entry.hooks.Stop]);
    if (!windows) assert.equal(fs.statSync(file).mode & 0o777, 0o600);
    const { mtimeMs } = fs.statSync(file);
    assert.deepEqual(states(placing.place(root)), ['kept']); assert.equal(fs.statSync(file).mtimeMs, mtimeMs);
    assert.deepEqual(states(placing.place(none)), ['removed']); assert.equal(fs.readFileSync(file, 'utf8'), text);
    assert.deepEqual(states(placing.place(none)), ['none']);
  }

  // The entry of another release is replaced, and one that somebody moved is found.
  const older = structuredClone(entry); older.hooks.Stop[0].hooks[0].timeout = 5; delete older.hooks.SessionEnd;
  fs.writeFileSync(file, JSON.stringify(claude.guard.put(OTHER, older))); assert.deepEqual(seen(), ['GUARD_MISSING']);
  assert.deepEqual(states(placing.place(root)), ['placed']); assert.deepEqual(seen(), []);
  fs.writeFileSync(file, JSON.stringify({ disableAllHooks: true, ...entry })); assert.deepEqual(seen(), ['GUARD_OFF']);

  // A link stays a link.
  const real = path.join(home, 'real.json'); fs.writeFileSync(real, '{}'); fs.rmSync(file);
  let linked = true; try { fs.symlinkSync(real, file); } catch (e) { if (e.code !== 'EPERM') throw e; linked = false; } // Windows does not let everybody make one.
  if (linked) { assert.deepEqual(states(placing.place(root)), ['placed']); assert.ok(fs.lstatSync(file).isSymbolicLink()); assert.deepEqual(JSON.parse(fs.readFileSync(real, 'utf8')), entry); }
});

test('T4-59 a foreign guard is told and stays alone, and a file that cannot be read stays', t => {
  const { home, userSettings } = fakeAgent(t), file = settingsFile(home), seen = () => placing.look(root, ['claude']).map(w => w.code);
  const foreign = { ...OTHER, hooks: { PostToolUse: [{ matcher: '*', hooks: [{ type: 'command', command: 'node tools/usage-guard.mjs' }] }] } };
  userSettings(foreign); assert.deepEqual(states(placing.place(root)), ['foreign', 'GUARD_FOREIGN']); assert.deepEqual(seen(), ['GUARD_FOREIGN']); assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')), foreign);
  userSettings(claude.guard.put(foreign, entry)); assert.deepEqual(states(placing.place(root)), ['foreign', 'GUARD_FOREIGN']); assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')), foreign);
  for (const text of ['{ "a": 1, // note\n}', '[]', '{"hooks":[]}'.replace('[]', '{"Stop":{}}')]) {
    userSettings(text); assert.deepEqual(states(placing.place(root)), ['failed', 'GUARD_FAILED']); assert.deepEqual(states(placing.place(null)), ['failed', 'GUARD_FAILED']);
    assert.deepEqual(seen(), ['GUARD_FAILED']); assert.equal(fs.readFileSync(file, 'utf8'), text);
  }
});

test('T4-59 an agent without hooks is named', t => {
  fakeAgent(t); const { list } = adapters, { guard: _, ...bare } = claude;
  adapters.list = () => [{ ...bare, id: 'other' }]; t.after(() => { adapters.list = list; });
  assert.deepEqual(placing.look(root, ['other']).map(w => w.code), ['GUARD_UNAVAILABLE']); assert.deepEqual(placing.look(root, []), []); assert.deepEqual(placing.place(root), { guards: [], warnings: [] });
});

// --- The whole way: a clean profile, the installer, and a stand-in for the agent that reads the settings and runs what stands there.
const bash = () => { if (!windows) return 'sh'; for (let at = path.resolve(git(process.cwd(), '--exec-path')); path.dirname(at) !== at; at = path.dirname(at)) if (fs.existsSync(path.join(at, 'bin', 'bash.exe'))) return path.join(at, 'bin', 'bash.exe'); throw new Error('no bash'); };
function fire(home, event, more = {}) {
  const groups = JSON.parse(fs.readFileSync(settingsFile(home), 'utf8')).hooks?.[event] ?? [], input = JSON.stringify({ hook_event_name: event, session_id: 'whole-way', cwd: home, ...more });
  return Promise.all(groups.flatMap(g => g.hooks).filter(h => h.command.includes('.wizzed')).map(h => new Promise((resolve, reject) => {
    const child = spawn(bash(), ['-c', h.command], { cwd: home, env: process.env, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] }), out = { stdout: '', stderr: '' };
    for (const s of ['stdout', 'stderr']) child[s].setEncoding('utf8').on('data', d => { out[s] += d; });
    child.stdin.on('error', () => {}).end(input);
    child.on('error', reject).on('close', exitCode => resolve({ exitCode, ...out }));
  }))).then(all => { assert.equal(all.length, 1, event); return all[0]; });
}
const report = (percent, at) => { const r = REPORT(percent); r.rate_limits.limits[0].resets_at = at; return { usage: { report: r } }; };

test('T4-59 after the installation alone a session saves at the limit and goes on after the reset', async t => {
  const agent = fakeAgent(t, { usage: 10 }), { home } = agent, from = await maker(t), silent = { exitCode: 0, stdout: '', stderr: '' };
  agent.userSettings(OTHER);
  const old = release(t, from, { version: '1.0.0' }), now = release(t, from, { version: '1.1.0' });
  fs.rmSync(path.join(old, 'adapters', 'claude', 'guard.json'));
  const guards = r => { assert.equal(r.exitCode, 0, r.stdout + r.stderr); return r.value.data.guards.map(g => g.state); }, settings = () => JSON.parse(fs.readFileSync(settingsFile(home), 'utf8'));
  assert.deepEqual(guards(await install(old, home)), ['none']); assert.deepEqual(settings(), OTHER);
  assert.deepEqual(guards(await install(now, home)), ['placed']);
  const placed = settings(); assert.deepEqual(guards(await install(now, home)), ['kept']); assert.deepEqual(settings(), placed);

  agent.be(report(93, null)); // The time of the reset is not told.
  const save = await fire(home, 'UserPromptSubmit');
  assert.equal(save.exitCode, 2, save.stderr); assert.match(save.stderr, /used to 93 %/); assert.equal(save.stdout, '');
  // Another account in the meantime: the stored reading grows old, and the next look finds room.
  const state = path.join(home, '.wizzed', 'state', 'guard', 'claude'), session = path.join(state, 'sessions', 'whole-way.json');
  const known = JSON.parse(fs.readFileSync(session, 'utf8')), reading = JSON.parse(fs.readFileSync(path.join(state, 'reading.json'), 'utf8'));
  fs.writeFileSync(session, JSON.stringify({ ...known, limit: { ...known.limit, until: Date.now() + 1000, next: Date.now() + 1000 } })); fs.writeFileSync(path.join(state, 'reading.json'), JSON.stringify({ ...reading, at: 0 }));
  agent.be({ usage: 2 });
  const go = await fire(home, 'Stop');
  assert.equal(go.exitCode, 2, go.stderr); assert.match(go.stderr, /room again/);
  assert.ok(!fs.readFileSync(session, 'utf8').includes('@')); // No account anywhere.

  // What is broken or old is silent, and never stops the agent.
  assert.deepEqual(await fire(home, 'Stop'), silent); assert.deepEqual(await fire(home, 'PostToolUse', { agent_id: 'sub' }), silent);
  assert.deepEqual(await fire(home, 'SessionEnd'), silent); assert.deepEqual(await fire(home, 'Stop', { session_id: '../x' }), silent);

  const doctor = await shell(bin(home, 'wz'), ['doctor', '--json'], { home }), codes = doctor.value.warnings.map(w => w.code);
  assert.deepEqual(codes.filter(c => c.startsWith('GUARD')), []);

  const back = () => shell(bin(home, 'wz-install'), ['--back', '--json'], { home });
  assert.deepEqual(guards(await back()), ['removed']); assert.deepEqual(settings(), OTHER);
  assert.deepEqual(guards(await back()), ['placed']); assert.deepEqual(settings(), placed);
  const gone = await shell(bin(home, 'wz-install'), ['--remove', '--json'], { home });
  assert.deepEqual(guards(gone), ['removed']); assert.deepEqual(gone.value.data.skills.map(s => s.state), ['removed']); assert.deepEqual(settings(), OTHER);
  assert.ok(fs.existsSync(bin(home, 'wz')));
  assert.equal((await shell(bin(home, 'wz-install'), ['--remove', '--back', '--json'], { home })).exitCode, 2);
});

test('T4-59 the command says when it is used in another way', t => {
  const { home, cwd } = fakeAgent(t);
  assert.equal(JSON.parse(wz(['guard', 'claude', '--json'], { cwd, home }).stdout).errors[0].code, 'WRONG_USE');
});
