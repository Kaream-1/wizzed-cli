'use strict';
// Agents in the CI of a project (R2-31): can a text of somebody outside reach one that may write or that sees a secret?
// What the platforms, the triggers and the agents are called is data in schema/defaults.json. This reads only the few parts of a
// workflow that the question needs, and when it is unsure it reports: a false alarm costs a look, silence could cost the project.
const fs = require('fs'), path = require('path');
const { WzError } = require('./envelope.js');
const { scratch } = require('./copy.js');
const engines = require('./engines.js');
const { git } = require('./git.js');
const { matches } = require('./paths.js');
const { capture } = require('./process.js');
const wrapper = require('../engines/wrappers/workflows.js');

const defaults = () => JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'schema', 'defaults.json'), 'utf8')).ci;

const withoutComments = text => text.split(/\r?\n/).map(l => /^\s*#/.test(l) ? '' : l);
const indent = l => l.search(/\S/);
const key = name => new RegExp(`^(["']?)${name}\\1\\s*:(.*)$`);

// The lines under a key that begins its line: { rest, lines }, or null.
function block(lines, name) {
  const at = lines.findIndex(l => key(name).test(l));
  if (at < 0) return null;
  const end = lines.findIndex((l, i) => i > at && /^[^\s-]/.test(l));
  return { rest: lines[at].match(key(name))[2].replace(/\s#.*$/, '').trim(), lines: lines.slice(at + 1, end < 0 ? undefined : end).map(l => l.replace(/\s#.*$/, '')) };
}
// The names directly under it, whether they are keys or items of a list.
function names({ rest, lines }) {
  if (rest) return [rest, .../^[[{]/.test(rest) ? lines : []].join(' ').match(/[\w-]+/g) ?? [];
  const filled = lines.filter(l => l.trim()), least = Math.min(...filled.map(indent));
  return filled.filter(l => indent(l) === least).map(l => l.trim().match(/^(?:-\s*)?["']?([\w-]+)/)?.[1]).filter(Boolean);
}

// The text of each job, so that one with stated permissions does not speak for another.
function jobs(lines) {
  const found = block(lines, 'jobs');
  if (!found || found.rest) return [found?.rest ?? ''];
  const least = Math.min(...found.lines.filter(l => l.trim()).map(indent)), all = [];
  for (const l of found.lines) if (l.trim() && indent(l) === least) all.push([l]); else all.at(-1)?.push(l);
  return all.map(j => j.join('\n'));
}

// What a text gives to whoever runs in it: ["write access", "the secret X", …]. The key of the platform itself, `automatic`, can only
// do what the permissions say, so it is no secret of its own.
function access(lines, automatic) {
  const text = lines.join('\n'), found = new Set();
  if (/:\s*["']?write(-all)?["']?\s*(?=$|[,}#])/m.test(text)) found.add('write access');
  else if (block(lines, 'jobs') && !block(lines, 'permissions') && jobs(lines).some(j => !/^\s+["']?permissions["']?\s*:|[{,]\s*permissions\s*:/m.test(j))) found.add('the usual permissions of the project, because the workflow does not state its own');
  for (const [, name] of text.matchAll(/\bsecrets\s*(?:\.\s*|\[\s*["'])([\w-]+)/g)) if (!automatic.includes(name.toUpperCase())) found.add(`the secret ${name}`);
  if (/\bsecrets\s*:\s*["']?inherit\b|\(\s*secrets\s*\)/.test(text)) found.add('all secrets');
  return [...found];
}

// The workflow and everything of the project that it calls, also through others: [{ file, lines }]
function reached(file, files, seen = new Set()) {
  if (seen.has(file) || !files.has(file)) return [];
  seen.add(file);
  const lines = withoutComments(files.get(file)), called = lines.flatMap(l => l.match(/\buses\s*:\s*["']?\.\/([^\s"'#,}]+)/)?.[1] ?? []).map(p => p.replace(/\/$/, ''));
  return [{ file, lines }, ...called.flatMap(p => [p, `${p}/action.yml`, `${p}/action.yaml`].flatMap(f => reached(f, files, seen)))];
}

// `files` is Map(path → text). { reports: [{ file, agent, place, triggers, access }], agents: [file], unread: [file] }
function look(files, { workflows, outside, agents: patterns, others, automatic } = defaults()) {
  const isAgent = patterns.map(p => new RegExp(p, 'i')), reports = [], agents = new Set(), unread = [];
  const agentIn = ({ file, lines }) => { for (const [i, l] of lines.entries()) for (const p of isAgent) { const m = l.match(p); if (m) return { agent: m[0].trim(), place: `${file}:${i + 1}` }; } return null; };
  for (const file of [...files.keys()].sort()) {
    if (others.some(p => matches(p, file))) { if (agentIn({ file, lines: withoutComments(files.get(file)) })) unread.push(file); continue; }
    if (!workflows.some(p => matches(p, file))) continue;
    const parts = reached(file, files), found = parts.map(agentIn).find(Boolean);
    if (!found) continue;
    agents.add(file);
    const on = block(parts[0].lines, 'on');
    if (!on) { unread.push(file); continue; }
    const triggers = [...new Set(names(on))].filter(n => outside.includes(n)), given = [...new Set(parts.flatMap(p => access(p.lines, automatic)))];
    if (triggers.length && given.length) reports.push({ file, ...found, triggers, access: given });
  }
  return { reports, agents: [...agents], unread };
}

// The files of the CI as they are here, also those that are not committed yet: Map(path → text)
async function filesOf(root) {
  const { workflows, others } = defaults(), { stdout } = await git(['ls-files', '--cached', '--others', '--exclude-standard', '-z'], { cwd: root });
  const wanted = [...workflows, ...others, '**/action.yml', '**/action.yaml'], files = new Map();
  for (const file of new Set(stdout.split('\0').filter(f => wanted.some(p => matches(p, f))))) {
    try { files.set(file, fs.readFileSync(path.join(root, file), 'utf8')); } catch (e) { if (!['ENOENT', 'EISDIR'].includes(e.code)) throw e; }
  }
  return files;
}

// What the engine finds in the workflows that start an agent. Only those: the rest of the CI is not the question here.
// Without the engine, or without its whole answer, that is said. { errors, warnings }
async function weaknesses(files, agents) {
  if (!agents.length) return { errors: [], warnings: [] };
  const unknown = message => ({ errors: [], warnings: [{ code: 'CI_NOT_READ', message: `The workflows with an agent were not looked through for other weaknesses: ${message}`, hint: null }] });
  const place = await scratch();
  try {
    for (const [file, text] of files) if (agents.includes(file)) { fs.mkdirSync(path.dirname(path.join(place.root, file)), { recursive: true }); fs.writeFileSync(path.join(place.root, file), text); }
    const { words, env } = await engines.command([`${engines.PREFIX}workflows`, ...wrapper.words({ folder: place.root })], process.env);
    const { stdout, stderr, exitCode } = await capture(words, { cwd: place.root, env });
    if (exitCode) return unknown(stderr.trim().split(/\r?\n/).at(-1));
    const found = wrapper.read(stdout, place.root).map(f => ({ code: 'CI_WEAKNESS', message: `${f.file}:${f.line} starts an agent and has a weakness: ${f.text} (${f.rule})`, hint: null, serious: f.serious }));
    const of = serious => found.filter(f => f.serious === serious).map(({ serious: _, ...f }) => f);
    return { errors: of(true), warnings: of(false) };
  } catch (e) {
    if (e instanceof WzError || e instanceof SyntaxError) return unknown(e.message);
    throw e;
  } finally { place.remove(); }
}

const errorOf = ({ file, agent, place, triggers, access: given }) => ({
  code: 'AGENT_IN_CI', message: `${file}: a text from outside can reach an agent ("${agent}", ${place}) through ${triggers.join(', ')}, and it has ${given.join(', ')}`,
  hint: 'Start it by hand or on a schedule, or take away write access and secrets. If a condition lets only certain people start it, wz cannot judge that' });
const warningOf = file => ({ code: 'CI_NOT_READ', message: `${file} starts an agent, but wz cannot read who can start it and what it may do`, hint: 'Look at it yourself: no text from outside together with write access or secrets' });

module.exports = { look, filesOf, weaknesses, errorOf, warningOf };
