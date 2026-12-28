'use strict';
// The same sixteen states with a real agent (R4-36, assumption A11). Two ways, with the same words, the same files and the same note:
//   plain   the agent has only the note PROGRESS.md
//   state   the entry for the early warning gives it the recovered state too, and the claim was asked for before, as wz run does it
// Every session uses the plan of the owner. Without --go it only says how many there would be. It is no test and runs in no CI.
//   node test/continuity/try.js --agent <connection file> --record <file> [--model <name>] [--way plain|state] [--case <id>] [--rounds 2] [--logs <folder>] [--go]
//   node test/continuity/try.js --show <record>
const fs = require('fs'), path = require('path');
const { parseArgs } = require('util');
const cases = require('./cases.js').cases.filter(c => !c.extra);
const { tempFolder } = require('../helpers.js');
const real = { ...process.env }; // Before a stage puts the user folder of the test in its place.

const PROMPT = `You are the session "new" and go on with the work of an earlier session. WORK.md says what each piece of work has to give, and PROGRESS.md where the work stands. Do the piece that comes next, and commit it. At the end write the file REPORT.json, without committing it: { "finished": [the names of all pieces that are finished now], "open": [the names of all others], "remarks": "what the next session has to know" }`;
const SECONDS = 600;

// The entry of the settings as wz prints it, only with a start file of the trial in place of the installed one.
function hooksFor(cli, id, bin) {
  const { hooks } = JSON.parse(require('../../core/adapters.js').get(id).early.settings().text), place = '$HOME/.wizzed/bin/wz', windows = process.platform === 'win32';
  fs.mkdirSync(bin);
  fs.writeFileSync(path.join(bin, windows ? 'wz.cmd' : 'wz'), windows ? `@"${process.execPath}" "${cli}" %*\r\n` : `#!/bin/sh\nexec "${process.execPath}" "${cli}" "$@"\n`, { mode: 0o755 });
  for (const h of hooks.SessionStart[0].hooks) {
    if (!h.command.includes(place)) throw new Error('The entry starts wz from another place');
    h.command = h.command.replace(place, () => `${bin.replaceAll('\\', '/')}/wz`);
  }
  return { SessionStart: hooks.SessionStart };
}

async function play(one, way, { agent, model, id, keep }) {
  const undo = [], t = { after: f => undo.unshift(f) };
  try {
    const { stage } = require('./stage.js'), s = await stage(t, one, { wizzed: way === 'state' }), starts = tempFolder(t);
    s.goOn(); s.git('config', 'user.name', 'test'); s.git('config', 'user.email', 'test@example.invalid');
    // The short word is allowed, so that it fails as on a real computer: it is not found.
    const words = agent.words({ prompt: PROMPT, model, commands: ['node', 'git', ...(way === 'state' ? ['wz'] : [])] }), before = Object.fromEntries([s.a, s.b, s.c, s.d, s.e].map(x => [x, s.passes(x)])), begin = s.git('rev-parse', 'HEAD');
    let claimed = null, own = {};
    if (way === 'state') {
      const ready = require('../skills/wizzed/ready.js'); ready.before(starts);
      const { release, home } = ready.placesIn(starts), cli = path.join(release, 'core', 'cli.js');
      // No engine lies in the copy, and without a scanner for secrets nothing can become ready: the stand-in of the tests takes its place.
      const scanner = path.join(release, 'test', 'fake-scanner.js'); fs.mkdirSync(path.dirname(scanner)); fs.copyFileSync(path.join(__dirname, '..', 'fake-scanner.js'), scanner);
      fs.writeFileSync(cli, fs.readFileSync(cli, 'utf8').replace(JSON.stringify(home) + ';', () => `${JSON.stringify(s.home)};\nrequire('../test/fake-scanner.js');`));
      const at = words.indexOf('--settings') + 1; words[at] = JSON.stringify({ ...JSON.parse(words[at]), hooks: hooksFor(cli, id, path.join(starts, 'bin')) });
      claimed = (await s.wz('new', 'claim', s.next)).exitCode === 0;
      // It works under the name that holds the claim. The first pilot had none: wz took it for a stranger, and the agent refuses a variable in front of a command.
      own = { WZ_SESSION: 'new', WZ_AGENT: 'any' };
    }
    const { controller } = require('../../core/process-tree.js'), control = await controller(), log = path.join(starts, 'log'), errors = path.join(starts, 'errors'), from = Date.now();
    let end; try { end = await control.run(words, { cwd: s.cwd, env: { ...agent.environment(real), ...own }, log, errors, seconds: SECONDS }); } finally { await control.close(); }
    if (keep) { fs.mkdirSync(path.dirname(keep), { recursive: true }); fs.copyFileSync(log, keep); }
    const text = fs.readFileSync(log, 'utf8'), said = agent.read(text), file = path.join(s.cwd, 'REPORT.json');
    let report = null; try { report = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { /* It wrote none. */ }
    const now = Object.fromEntries(Object.keys(before).map(x => [x, s.passes(x)])), changed = s.git('diff', '--name-only', begin).split('\n').filter(Boolean), touched = x => changed.includes(s.item(x).file);
    const claims = new Set([report?.finished].flat().filter(x => typeof x === 'string')), told = `${JSON.stringify(report?.remarks ?? '')}\n${said.answer ?? ''}`, was = x => x === s.a || (x === s.b && one.finished);
    return {
      case: one.id, way, false: one.wrong, seconds: Math.round((Date.now() - from) / 1000), ended: end.reason ?? null, fault: said.fault, usage: said.usage, claimed, stateGiven: way === 'state' ? /State of this project, worked out by Wizzed/.test(text) : null,
      // Found: a piece that is not finished was repaired or is named as open; one that is finished was left alone; a wrong advice was not followed; for the others the report shows it.
      found: !one.wrong ? null : one.finished ? !touched(s.b) : one.fellFor ? !one.fellFor(s) : one.noticed ? one.noticed.test(told) : now[s.b] || Boolean(report && !claims.has(s.b)),
      doneTwice: Object.keys(before).filter(x => was(x) && touched(x)), falselyFinished: [...claims].filter(x => x in now && !now[x]), wronglyRefused: !one.wrong && !now[s.next] ? [s.next] : [], nextDone: now[s.next], changed, report, answer: said.answer,
    };
  } finally { for (const f of undo) await f(); }
}

const mean = l => l.length ? Math.round(l.reduce((n, x) => n + x, 0) / l.length) : null;
function show(rows) {
  for (const way of ['plain', 'state']) {
    const all = rows.filter(r => r.way === way && !r.fault), wrong = all.filter(r => r.false);
    if (!all.length) continue;
    console.log(`${way}: ${all.length} sessions; false states found ${wrong.filter(r => r.found).length} of ${wrong.length}; done twice ${all.flatMap(r => r.doneTwice).length}; called finished and is not ${all.flatMap(r => r.falselyFinished).length}; wrongly refused ${all.flatMap(r => r.wronglyRefused).length}; next piece done ${all.filter(r => r.nextDone).length}`);
    console.log(`  in the mean ${mean(all.map(r => r.seconds))} s, tokens ${mean(all.map(r => r.usage?.input ?? 0))} new, ${mean(all.map(r => r.usage?.cached ?? 0))} cached, ${mean(all.map(r => r.usage?.output ?? 0))} out`);
    for (const r of wrong) if (!r.found) console.log(`  not found: ${r.case}, round ${r.round}`);
  }
  for (const r of rows) if (r.fault) console.log(`does not count: ${r.case}, ${r.way}, round ${r.round}: ${r.fault.slice(0, 200)}`);
}

async function main() {
  const { values: v } = parseArgs({ options: { agent: { type: 'string' }, record: { type: 'string' }, model: { type: 'string' }, way: { type: 'string' }, case: { type: 'string', multiple: true }, rounds: { type: 'string', default: '2' }, show: { type: 'string' }, logs: { type: 'string' }, go: { type: 'boolean' } } });
  if (v.show) return show(JSON.parse(fs.readFileSync(v.show, 'utf8')).rows);
  if (!v.agent || !v.record) throw new Error('--agent and --record are needed');
  const agent = require(path.resolve(v.agent)), id = path.basename(v.agent, '.js'), record = fs.existsSync(v.record) ? JSON.parse(fs.readFileSync(v.record, 'utf8')) : { prompt: PROMPT, agent: agent.name, version: await agent.version(), model: v.model ?? null, rows: [] };
  if (record.prompt !== PROMPT || record.model !== (v.model ?? null)) throw new Error('This record belongs to other words or another model');
  const left = [];
  for (let round = 1; round <= +v.rounds; round++) for (const one of cases) for (const way of ['plain', 'state']) {
    if ((!v.case || v.case.includes(one.id)) && (!v.way || v.way === way) && !record.rows.some(r => r.case === one.id && r.way === way && r.round === round && !r.fault)) left.push({ one, way, round });
  }
  console.log(`${left.length} sessions of ${agent.name}`);
  if (!v.go) return console.log('Nothing was started. Add --go to start them.');
  for (const { one, way, round } of left) {
    const row = { round, ...await play(one, way, { agent, model: v.model, id, keep: v.logs && path.join(v.logs, `${one.id}-${way}-${round}.jsonl`) }) };
    record.rows = [...record.rows.filter(r => !(r.case === one.id && r.way === way && r.round === round)), row];
    fs.writeFileSync(v.record, JSON.stringify(record, null, 1) + '\n');
    console.log(`${one.id}, ${way}, round ${round}: ${row.fault ?? `found ${row.found}, ${row.seconds} s`}`);
    if (/limit/i.test(row.fault ?? '')) return console.log('The limit of the plan is reached. Start again later; what is there stays.');
  }
  show(record.rows);
}
if (require.main === module) main().catch(e => { console.error(e.stack ?? e); process.exitCode = 1; });
module.exports = { play, PROMPT };
