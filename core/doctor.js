'use strict';
// Looks at the installation and at the project, and changes nothing (Spec 01, section 7).
const { EXIT, WzError } = require('./envelope.js');
const { home } = require('./config.js');
const engines = require('./engines.js');
const { capture } = require('./process.js');
const { repositoryRoot } = require('./git.js');
const intake = require('./intake.js');
const isolation = require('./isolation.js');
const workplace = require('./workplace.js');
const { probe } = require('./needs.js');
const { controller } = require('./process-tree.js');
const profile = require('./profile.js');
const agentsInCi = require('./ci-agents.js');
const adapters = require('./adapters.js');
const bans = require('./bans.js');
const focus = require('./focus.js');
const learning = require('./learning.js');
const register = require('./register.js');
const startSkill = require('./start-skill.js');
const guard = require('./guard-place.js');
const { weaknesses } = require('../engines/weaknesses.js');
const { version } = require('../package.json');

const LEAST_GIT = [2, 53];

async function gitState(cwd) {
  try {
    const { stdout } = await capture(['git', '--version'], { cwd }), [, major, minor] = stdout.match(/(\d+)\.(\d+)/) ?? [];
    const old = !major || +major < LEAST_GIT[0] || (+major === LEAST_GIT[0] && +minor < LEAST_GIT[1]);
    return { version: stdout.trim(), warnings: old ? [{ code: 'GIT_OLD', message: `${stdout.trim()}: wz is made for Git ${LEAST_GIT.join('.')} or newer` }] : [], errors: [] };
  } catch (e) {
    if (e.code !== 'COMMAND_NOT_FOUND') throw e;
    return { version: null, warnings: [], errors: [{ code: 'NO_GIT', message: 'Git was not found on this computer', hint: 'Install Git: https://git-scm.com' }] };
  }
}

// Only the sets that this device has are expected here.
async function engineStates(sets) {
  const errors = [], warnings = [], found = [];
  for (const e of engines.list().engines.filter(x => sets.includes(x.set))) {
    const state = await engines.stateOf(e);
    found.push({ id: e.id, name: e.name, version: e.version, state, weaknesses: null });
    if (state !== 'ok' && engines.expected(e)) errors.push(engines.fault(e, state));
  }
  return { found, errors, warnings };
}

async function weaknessesOf(found) {
  const asked = engines.list().engines.filter(e => found.some(f => f.id === e.id))
    .flatMap(e => e.files.filter(f => f.system === engines.system && f.part).map(f => ({ engine: e, part: f.part })));
  let lists;
  try { lists = await weaknesses(asked.map(a => a.part)); } catch (e) {
    return { errors: [{ code: 'WEAKNESSES_UNKNOWN', message: `Published weaknesses could not be looked up: ${e.cause?.code ?? e.message}`, hint: 'Try again with a network connection. This does not mean that there are none' }], warnings: [] };
  }
  const errors = [], warnings = [];
  for (const f of found) f.weaknesses = [];
  asked.forEach(({ engine, part }, i) => {
    for (const w of lists[i]) {
      found.find(f => f.id === engine.id).weaknesses.push({ ...w, part: `${part.name} ${part.version}` });
      if (w.serious) errors.push({ code: 'ENGINE_WEAKNESS', message: `The engine "${engine.id}" holds ${part.name} ${part.version} with the published weakness ${w.id} (${w.severity})${w.summary && `: ${w.summary}`}`, hint: 'It needs a new release of Wizzed. Until then do not use this engine' });
    }
  });
  for (const f of found) {
    const rest = f.weaknesses.filter(w => !w.serious);
    if (rest.length) warnings.push({ code: 'ENGINE_WEAKNESS', message: `The engine "${f.id}" has published weaknesses that are not rated serious: ${rest.map(w => `${w.id} (${w.severity})`).join(', ')}` });
  }
  return { errors, warnings };
}

// Agents in the CI of the project (R2-31). It needs no profile, so a project without one gets the answer too.
async function ciState(cwd) {
  const root = await repositoryRoot(cwd).catch(e => { if (['NO_REPOSITORY', 'COMMAND_NOT_FOUND'].includes(e.code)) return null; throw e; });
  if (!root) return { agents: [], errors: [], warnings: [] };
  const files = await agentsInCi.filesOf(root), { reports, agents, unread } = agentsInCi.look(files), more = await agentsInCi.weaknesses(files, agents);
  return { agents, errors: [...reports.map(agentsInCi.errorOf), ...more.errors], warnings: [...unread.map(agentsInCi.warningOf), ...more.warnings] };
}

// The agents that wz can start. None of them has to be here: the checks need no agent.
const AGENT_STATES = { tested: 'ok', newer: 'newer', older: 'too old', unknown: 'unknown' };
async function agentStates(cwd, all = adapters.list(), known = []) {
  const found = await Promise.all(all.map(async (a, i) => ({ id: a.id, ...known[i] ?? await adapters.versionOf(a, { cwd }), memoryOff: a.manifest.capabilities.memoryOff?.status === 'supported', maxTested: a.manifest.agentVersions.maxTested, min: a.manifest.agentVersions.min })));
  const warnings = found.flatMap(f => f.state === 'older' ? [{ code: 'AGENT_OLD', message: `The agent "${f.id}" has version ${f.version}; its adapter needs ${f.min}`, hint: 'Update the agent' }]
    : f.state === 'unknown' ? [{ code: 'AGENT_UNKNOWN', message: `The agent "${f.id}" is here but does not tell its version`, hint: null }] : []);
  for (const f of found) if (f.state !== 'absent' && !f.memoryOff) warnings.push({ code: 'AGENT_MEMORY', message: `The own memory of the agent "${f.id}" cannot be switched off, so it may not review`, hint: null });
  for (const a of all) if (register.untrue(a)) warnings.push({ code: 'ABILITY_NOT_TRUE', message: `The agent "${a.id}": ${register.notTrue(a)}`, hint: 'wz goes on with a new session, which reads the old conversation' });
  return { found, warnings, errors: [] };
}
// What a session that a person starts by hand gets beside the tools of its agent. Those of wz get none of it. Nothing here is a fault, and the names come from files, so no control character is passed on.
function toolServers(root, all = adapters.list(), env = process.env) {
  const warnings = [], clean = s => s.replace(/[\p{C}]/gu, '?').slice(0, 80);
  for (const a of all) {
    let list;
    try { list = a.toolServers?.({ folder: root, env }) ?? []; } catch (e) { warnings.push({ code: 'TOOL_SERVERS_UNREADABLE', message: `The tool servers of the agent "${a.id}" are not known: ${e.message}`, hint: null }); continue; }
    if (list.length) warnings.push({ code: 'TOOL_SERVERS', message: `A session that you start by hand with the agent "${a.id}" can also use these tool servers (MCP): ${list.map(s => `${clean(s.name)} (${s.where})`).join(', ')}`, hint: 'Sessions of wz get none of them. Remove in the agent what you do not need. Connections of your account and of plugins are not seen here' });
  }
  return { errors: [], warnings };
}
// The isolation of each agent here (R4-24). That it is missing is no fault: work that a person watches needs none. A workplace that cannot be used is one.
const UNSAFE = 'so nothing of it starts by itself on this device';
const isolationLine = s => `${s.state.padEnd(12)}isolation of ${s.agent}${s.way ? `, ${s.way}` : ''}${s.state === 'proven' ? `, tried ${s.at.slice(0, 16).replace('T', ' ')}` : `: ${s.reason}, ${UNSAFE}`}`;
async function isolationState(cwd, here, all = adapters.list(), env = process.env) {
  const errors = [], warnings = [], root = await repositoryRoot(cwd).catch(() => null), found = root && await profile.load(root).catch(() => null), lines = [], states = [];
  for (const a of all.filter(x => here.includes(x.id))) {
    const s = await isolation.stateOf(a, { env });
    const routes = isolation.wayOf(a) ? isolation.routesOf(a, found?.profile) : [];
    states.push({ ...s, routes }); lines.push(isolationLine(s), ...(s.state === 'proven' ? routes.map(r => `  ${r.address} (${r.purpose}) leaves open: ${r.leaves}`) : []));
  }
  let place = null;
  if (found) try { place = await workplace.of(root, found); if (!place && states.length) lines.push('no workplace file: in the isolation are only the tools that it brings itself'); } catch (e) {
    if (!(e instanceof WzError)) throw e;
    errors.push(...e.errors);
  }
  return { errors, warnings, lines, data: { agents: states, workplace: place && { file: place.file, sha256: place.sha256 } } };
}
// Opens one of each kind and tries to get out of it, builds the workplace, and asks the needs of the project in it.
async function tryIsolation({ cwd }, all = adapters.list()) {
  const root = await repositoryRoot(cwd).catch(() => null), found = root && await profile.load(root).catch(e => { if (e.code === 'NO_PROFILE') return null; throw e; }), rows = [], errors = [], warnings = [];
  for (const adapter of all) for (const purpose of isolation.PURPOSES) {
    let wall;
    try {
      wall = await isolation.open({ adapter, purpose, root, found });
      const tools = purpose === 'session' && wall.image ? await isolation.tools(wall, found.profile) : [];
      for (const t of tools.filter(x => !x.present)) errors.push({ code: 'NEED_ABSENT', message: `In the isolation: ${t.message}`, hint: 'Name it in the workplace file' });
      rows.push({ agent: adapter.id, purpose, ok: true, tried: wall.proof.tried, ms: wall.proof.ms, image: wall.image, tools, faults: [] });
    } catch (e) {
      if (!(e instanceof WzError)) throw e;
      rows.push({ agent: adapter.id, purpose, ok: false, tried: null, ms: null, image: null, tools: [], faults: e.data.faults ?? [e.message] }); errors.push(...e.errors);
      if (e.code !== 'ISOLATION_NOT_PROVEN') break; // The others would say the same.
    } finally { const why = await wall?.end(); if (why) warnings.push({ code: 'ISOLATION_LEFT', message: `The isolation ${wall.name} could not be removed: ${why}`, hint: null }); }
  }
  return { exitCode: errors.length ? EXIT.refused : EXIT.done, errors, warnings, data: { isolation: rows },
    text: rows.flatMap(r => [`${r.ok ? 'proven' : 'not proven'}  ${r.agent}, ${r.purpose}${r.ok ? `: ${r.tried.places} places and ${r.tried.addresses} addresses tried, ${(r.ms / 1000).toFixed(0)} seconds` : ''}`, ...r.faults.map(f => `  ${f}`), ...r.tools.map(t => `  ${t.message}`)]).join('\n') };
}
const agentLine = f => `${AGENT_STATES[f.state].padEnd(12)}${f.id}  ${f.version ?? 'version unknown'}${f.state === 'newer' ? `, tried up to ${f.maxTested}` : ''}`;

// The register of agents (R4-61). It asks each agent for its sign-in and its limits too, which takes up to half a minute. None of them has to be here, so nothing in it is an error.
const PARTS = [['AGENT_NOT_TRIED', f => f.trial === null, () => 'has not passed a trial yet, so it gets no session', null],
  ['AGENT_SIGNED_OUT', f => f.signedIn === false, () => 'is signed out', 'Sign in to it. wz does not do that'],
  ['AGENT_SIGN_IN_UNKNOWN', f => f.signedIn === register.UNKNOWN, f => `does not tell whether it is signed in: ${f.reasons.signedIn}`, null],
  ['AGENT_LIMITS_UNKNOWN', f => f.limits === register.UNKNOWN && f.signedIn !== false, f => `does not tell its limits: ${f.reasons.limits}`, 'No session starts without them']];
const ARRIVES = { running: 'in the turn that runs', restart: 'by a stop, after which it goes on', queued: 'with the next session' };
const lacking = f => Object.entries(f.abilities).filter(([name, status]) => status !== 'supported' && name !== 'message').map(([name, status]) => `${name} ${status}`);
function agentText(f) {
  if (!f.installed) return [`${f.agent}  not on this device`];
  const limits = f.limits === register.UNKNOWN ? register.UNKNOWN : f.limits.windows.map(w => `${w.windowKey} ${w.usedPercent} %`).join(', ');
  return [`${f.agent}  ${f.version === register.UNKNOWN ? 'version unknown' : `${f.version} (${f.versionState})`}`, `  signed in: ${{ true: 'yes', false: 'no' }[f.signedIn] ?? register.UNKNOWN}${f.signInEnds === register.UNKNOWN ? '' : `, until ${f.signInEnds.slice(0, 10)}`}`,
    `  trial: ${f.trial ? `passed with ${f.trial.version} on ${f.trial.at}` : 'none passed'}`, `  models: ${f.models.join(', ')}`, `  a message of the owner arrives ${ARRIVES[f.abilities.message] ?? 'with the next session'}`, `  limits: ${limits}`,
    `  can do: ${Object.entries(f.abilities).filter(([, status]) => status === 'supported').map(([name]) => name).join(', ') || 'nothing for certain'}`, ...(lacking(f).length ? [`  not or not wholly: ${lacking(f).join(', ')}`] : [])];
}
async function registerOf({ cwd }, all = adapters.list()) {
  const rows = await register.read(all, { cwd }), { warnings } = await agentStates(cwd, all, rows.map(f => ({ version: f.version === register.UNKNOWN ? null : f.version, state: f.installed ? f.versionState : 'absent' })));
  for (const f of rows.filter(r => r.installed)) for (const [code, holds, says, hint] of PARTS) if (holds(f)) warnings.push({ code, message: `The agent "${f.agent}" ${says(f)}`, hint });
  return { data: { agents: rows }, warnings, text: [...rows.flatMap(agentText), ...focus.lines()].join('\n') };
}

// Whether each agent here finds Wizzed by its name (R3-57). Only an installation places that skill, so a source has nothing to miss.
const startSkills = () => ({ errors: [], warnings: engines.installed().present ? startSkill.look(home('app', version)) : [] });

// Whether the usage guard stands beside the sessions of each agent here (R4-59).
const guards = agents => ({ errors: [], warnings: engines.installed().present ? guard.look(home('app', version), agents.found.filter(f => f.state !== 'absent').map(f => f.id)) : [] });

// Outside a project there is nothing to look at.
async function projectState(cwd) {
  try {
    const root = await repositoryRoot(cwd).catch(e => { if (['NO_REPOSITORY', 'COMMAND_NOT_FOUND'].includes(e.code)) return null; throw e; });
    if (!root) return { name: null, errors: [], warnings: [] };
    const { profile: p, target } = await profile.load(root), control = await controller(), errors = [], warnings = [];
    try {
      for (const [name, need] of Object.entries(p.needs)) {
        const r = await probe(name, need, { cwd: root, control, env: process.env });
        if (!r.present) errors.push({ code: 'NEED_ABSENT', message: r.message, hint: null });
      }
      const takes = await intake.look(root, target, { control, env: process.env });
      errors.push(...takes.errors); warnings.push(...takes.warnings);
    } finally { await control.close(); }
    return { name: p.project, errors, warnings: [...warnings, ...control.warnings] };
  } catch (e) {
    if (!(e instanceof WzError)) throw e;
    return { name: null, errors: e.errors, warnings: [] };
  }
}

const doctorCommand = {
  usage: 'wz doctor [--agents | --isolation]',
  summary: 'Looks for faults of the installation and of the project here: engines, their published weaknesses, Git, profile, needs, waiting time for new parts, agents on this device and in the CI, usage guard, bans of the owner. Also shows whether the project learns: failures that returned, first attempts, repairs, returns and usage. With --agents only the register of agents: version, sign-in, trial, abilities, models, limits. With --isolation it opens the isolation of each agent, tries to get out of it, and removes it again. Everything else changes nothing',
  words: [0, 0],
  options: { agents: { type: 'boolean' }, isolation: { type: 'boolean' } },
  async run({ cwd, options }) {
    if (options.agents && options.isolation) throw new WzError(EXIT.wrongUse, 'WRONG_USE', 'Use one of --agents and --isolation', this.usage);
    if (options.isolation) return tryIsolation({ cwd });
    if (options.agents) return registerOf({ cwd });
    const sets = engines.installed().sets;
    const [git, states] = [await gitState(cwd), await engineStates(sets)];
    const weak = await weaknessesOf(states.found), project = await projectState(cwd), ci = await ciState(cwd), agents = await agentStates(cwd), walls = await isolationState(cwd, agents.found.filter(f => f.state !== 'absent').map(f => f.id)), forbidden = bans.report(adapters.list()), learned = learning.look(project.name), parts = [git, states, weak, project, ci, agents, walls, forbidden, startSkills(), guards(agents), learned, toolServers(await repositoryRoot(cwd).catch(() => null))];
    const errors = parts.flatMap(p => p.errors), onlyUnknown = errors.length > 0 && errors.every(e => e.code === 'WEAKNESSES_UNKNOWN');
    return {
      exitCode: onlyUnknown ? EXIT.notReady : errors.length ? EXIT.problems : EXIT.done, errors, warnings: parts.flatMap(p => p.warnings),
      data: { version, folder: home(), runtime: process.version, system: engines.system, git: git.version, sets, engines: states.found, project: project.name, agents: agents.found, agentsInCi: ci.agents, isolation: walls.data, bans: forbidden.data, learning: learned.data },
      text: [`wz ${version}, ${git.version ?? 'no Git'}`, ...states.found.map(e => `${e.state.padEnd(12)}${e.id}  ${e.name} ${e.version}`), ...agents.found.filter(f => f.state !== 'absent').map(agentLine), ...walls.lines, ...learned.lines, ...(errors.length ? [] : ['No fault found'])].join('\n'),
    };
  },
};

module.exports = { agentStates, isolationState, tryIsolation, toolServers, registerOf, doctorCommand };
