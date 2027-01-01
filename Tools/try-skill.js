'use strict';
// Tries a skill with an agent, on its cases in test/skills/<skill>/ (R3-04, R3-05, R3-55). Without --go it only says how many sessions
// that would be, because each one uses the plan of the owner. docs/develop.md, "Skills", says how it is used.
const fs = require('fs'), path = require('path');
const { parseArgs } = require('util');
const { prepare, perform } = require('./skills/trial.js');
const { judge } = require('./skills/judge.js');
const { read } = require('./skills/text.js');
const { EXIT, WzError } = require('../core/envelope.js');

const USAGE = `usage: node Tools/try-skill.js <skill> --agent <connection file> [--model <name>] [--own <folder>] [--against <name>@<commit>=<folder>]
       [--only <id>] [--case <id>] [--rounds 3] [--until <round>] [--record <file>] [--keep <folder>] [--root <folder>] [--go]
       node Tools/try-skill.js --show <record> [--root <folder>]`;
const list = l => l.length ? ` (${l.join(', ')})` : '';

function show(trial, cases) {
  const s = judge(trial, cases), out = [`${trial.skill}, ${trial.agent} ${trial.agentVersion}, model ${trial.model ?? 'not chosen'}, ${trial.rounds} rounds${trial.cases ? `, only ${trial.cases.join(', ')}` : ''}`];
  for (const [name, t] of Object.entries(s.texts)) out.push(`${name}: ${t.met} of ${t.of} met; ${t.usage.runs} sessions, ${t.seconds} s, tokens ${t.usage.input} in, ${t.usage.cached} cached, ${t.usage.output} out${t.usage.unknown ? `, ${t.usage.unknown} not known` : ''}${t.refused ? `; ${t.refused} commands refused` : ''}${t.failed.length ? `; not held: ${t.failed.join(', ')}` : ''}`);
  for (const [name, t] of Object.entries(s.texts)) if (Object.keys(t.lines).length) out.push(`${name}: ${Object.values(t.lines).reduce((n, x) => n + x, 0)} lines of code in the middle of the rounds (${Object.entries(t.lines).map(([id, n]) => `${id} ${n}`).join(', ')})`);
  if (s.missing.length || trial.rounds < 3) return [...out, `no result yet: ${s.missing.length} runs are missing, and at least 3 rounds are needed`];
  for (const [name, c] of Object.entries(s.against)) out.push(`${name} is ${c.result === 'equal' ? 'as good as' : `${c.result} than`} ours: more${list(c.gained) || ' nothing'}, less${list(c.lost) || ' nothing'}`);
  if (s.effect) out.push(`the skill is ${s.effect.result === 'equal' ? 'as good as' : `${s.effect.result} than`} none: more${list(s.effect.gained) || ' nothing'}, less${list(s.effect.lost) || ' nothing'}${s.risks.length ? `; prevented: ${s.risks.join('; ')}` : ''}`, s.keep ? 'the skill stays' : 'the skill is removed (R3-05)');
  return out;
}

async function main() {
  const { values: v, positionals } = parseArgs({ allowPositionals: true, options: { agent: { type: 'string' }, model: { type: 'string' }, own: { type: 'string' }, against: { type: 'string', multiple: true }, only: { type: 'string', multiple: true }, case: { type: 'string', multiple: true }, rounds: { type: 'string' }, until: { type: 'string' }, record: { type: 'string' }, keep: { type: 'string' }, root: { type: 'string' }, show: { type: 'string' }, go: { type: 'boolean' } } });
  const root = path.resolve(v.root ?? path.join(__dirname, '..')), casesOf = skill => read('cases', path.join(root, 'test', 'skills', skill, 'cases.json'), 'cases.json').cases;
  if (v.show) { const trial = read('trial', path.resolve(v.show), v.show); return console.log(show(trial, casesOf(trial.skill)).join('\n')); }
  if (positionals.length !== 1 || !/^[a-z0-9-]+$/.test(positionals[0]) || !v.agent || [v.rounds, v.until].some(n => n !== undefined && !/^[1-9]$/.test(n))) throw new WzError(EXIT.wrongUse, 'WRONG_USE', USAGE);
  const agent = require(path.resolve(v.agent));
  const plan = await prepare(root, positionals[0], { agent, model: v.model, own: v.own, against: v.against, only: v.only, cases: v.case, rounds: v.rounds && +v.rounds, until: v.until && +v.until, record: v.record, keep: v.keep });
  for (const r of plan.replaced) console.log(`"${r.name}" changed: its ${r.runs} old runs no longer count`);
  console.log(`${plan.left.length} sessions of ${agent.name}, at most ${Math.ceil(plan.left.reduce((n, j) => n + j.case.seconds, 0) / 60)} minutes: ${plan.texts.map(t => t.name).join(', ')}`);
  if (!v.go) return console.log('Nothing was started. Add --go to start them.');
  const warnings = await perform(plan, agent, r => console.log(`${r.text}, ${r.case}, round ${r.round}: ${r.started ? 'started' : 'not started'}, ${Object.entries(r.met).map(([k, ok]) => `${k} ${ok ? 'met' : 'NOT met'}`).join(', ') || 'no checks'}${r.ended === 'timeout' ? ', time was up' : ''}`));
  for (const w of warnings) console.log(`warning: ${w.message}`);
  if (fs.existsSync(plan.file)) console.log([...show(plan.trial, plan.all), `record: ${plan.file}`].join('\n'));
}
main().catch(e => { console.error(e instanceof WzError ? `${e.message}${e.errors[0]?.hint ? `\n${e.errors[0].hint}` : ''}` : e.stack ?? e); process.exitCode = e.exitCode ?? (String(e.code).startsWith('ERR_PARSE_ARGS') ? EXIT.wrongUse : EXIT.outside); });
