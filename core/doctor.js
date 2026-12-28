'use strict';
// Looks at the installation and at the project, and changes nothing (Spec 01, section 7).
const { EXIT, WzError } = require('./envelope.js');
const { home } = require('./config.js');
const engines = require('./engines.js');
const { capture } = require('./process.js');
const { repositoryRoot } = require('./git.js');
const intake = require('./intake.js');
const { probe } = require('./needs.js');
const { controller } = require('./process-tree.js');
const profile = require('./profile.js');
const agentsInCi = require('./ci-agents.js');
const adapters = require('./adapters.js');
const bans = require('./bans.js');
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
async function agentStates(cwd, all = adapters.list()) {
  const found = await Promise.all(all.map(async a => ({ id: a.id, ...await adapters.versionOf(a, { cwd }), memoryOff: a.manifest.capabilities.memoryOff?.status === 'supported', maxTested: a.manifest.agentVersions.maxTested, min: a.manifest.agentVersions.min })));
  const warnings = found.flatMap(f => f.state === 'older' ? [{ code: 'AGENT_OLD', message: `The agent "${f.id}" has version ${f.version}; its adapter needs ${f.min}`, hint: 'Update the agent' }]
    : f.state === 'unknown' ? [{ code: 'AGENT_UNKNOWN', message: `The agent "${f.id}" is here but does not tell its version`, hint: null }] : []);
  for (const f of found) if (f.state !== 'absent' && !f.memoryOff) warnings.push({ code: 'AGENT_MEMORY', message: `The own memory of the agent "${f.id}" cannot be switched off, so it may not review`, hint: null });
  return { found, warnings, errors: [] };
}
const agentLine = f => `${AGENT_STATES[f.state].padEnd(12)}${f.id}  ${f.version ?? 'version unknown'}${f.state === 'newer' ? `, tried up to ${f.maxTested}` : ''}`;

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
  usage: 'wz doctor',
  summary: 'Looks for faults of the installation and of the project here: engines, their published weaknesses, Git, profile, needs, waiting time for new parts, agents on this device and in the CI, usage guard, bans of the owner. Changes nothing',
  words: [0, 0],
  async run({ cwd }) {
    const sets = engines.installed().sets;
    const [git, states] = [await gitState(cwd), await engineStates(sets)];
    const weak = await weaknessesOf(states.found), project = await projectState(cwd), ci = await ciState(cwd), agents = await agentStates(cwd), forbidden = bans.report(adapters.list()), parts = [git, states, weak, project, ci, agents, forbidden, startSkills(), guards(agents)];
    const errors = parts.flatMap(p => p.errors), onlyUnknown = errors.length > 0 && errors.every(e => e.code === 'WEAKNESSES_UNKNOWN');
    return {
      exitCode: onlyUnknown ? EXIT.notReady : errors.length ? EXIT.problems : EXIT.done, errors, warnings: parts.flatMap(p => p.warnings),
      data: { version, folder: home(), runtime: process.version, system: engines.system, git: git.version, sets, engines: states.found, project: project.name, agents: agents.found, agentsInCi: ci.agents, bans: forbidden.data },
      text: [`wz ${version}, ${git.version ?? 'no Git'}`, ...states.found.map(e => `${e.state.padEnd(12)}${e.id}  ${e.name} ${e.version}`), ...agents.found.filter(f => f.state !== 'absent').map(agentLine), ...(errors.length ? [] : ['No fault found'])].join('\n'),
    };
  },
};

module.exports = { agentStates, doctorCommand };
