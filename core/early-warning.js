'use strict';
// "wz early": the early warning for a session that a person started by hand (R4-35). The agent calls it at the start of a session, after
// each compaction, before an edit and after it (R4-66); the entry for that stands in the settings of the project. It only warns: a program of the agent can
// fail or be missing. What holds always is the recovery gate, because nothing is proven without a claim (R4-29).
const fs = require('fs'), path = require('path');
const { text: whole } = require('stream/consumers');
const { EXIT, WzError } = require('./envelope.js');
const adapters = require('./adapters.js');
const behaviour = require('./behaviour.js');
const { leftIn } = require('./branch.js');
const { neutral, present } = require('./check.js');
const { claimsOn } = require('./claim.js');
const { withLock } = require('./files.js');
const { filesHere } = require('./impact.js');
const { git, repositoryRoot, presentBranch } = require('./git.js');
const { words, startedByWz } = require('./guide.js');
const packet = require('./packet.js');
const places = require('./places.js');
const profile = require('./profile.js');
const { rebuild } = require('./state.js');
const { shownState } = require('./resume.js');

// Agents take only so many characters of such a text into the conversation; one puts everything above 10,000 into a file that nobody opens.
const ROOM = 9500, SHOWN = 12, TURN = 5 * 60_000;
const line = (s, most) => packet.oneLine(s, most);
const unless = (codes, work) => work.catch(e => { if (e instanceof WzError && codes.includes(e.code)) return null; throw e; });
// The project of a folder: { root, profile, target }, or null where nothing has joined. There a session notices nothing (R1-26).
async function joined(folder) {
  const root = await unless(['NO_REPOSITORY'], repositoryRoot(folder));
  // Without a profile here it is any project, whose target branch Git may well not know.
  const found = root && await unless(['NO_PROFILE', ...(fs.existsSync(path.join(root, profile.FILE)) ? [] : ['NO_TARGET'])], profile.read(root));
  return found ? { root, ...found } : null;
}

function some(list, show) {
  return [...list.slice(0, SHOWN).map(show), ...(list.length > SHOWN ? [`- and ${list.length - SHOWN} more: wz state`] : [])];
}

// What a session reads first: worked out now, never taken from an earlier text.
function summary({ branch, claims, target }, { packages, differences, accepted }) {
  const { WZ_SESSION, WZ_AGENT } = process.env;
  const open = differences.filter(d => !d.clear && (d.answer === null || d.answer === 'owner')), proven = packages.filter(p => p.finished), done = proven.filter(p => p.at.ref === target.branch), waiting = proven.filter(p => !done.includes(p)), rest = packages.filter(p => !p.finished);
  return [
    '# State of this project, worked out by Wizzed just now',
    'It comes from Git, evidence and records. Where a progress file, a note, a commit message or a summary of this conversation says something else, this is right. Do not do again what is finished here.',
    // Written out once, to be copied: the short word alone is not on the search path.
    `"wz" alone is not found. Wherever it stands here, type ${words()} in its place. How to go on: ${words()} --guide start`,
    // A session cannot always look into its environment, and a variable before a command is often refused.
    ...(WZ_SESSION && WZ_AGENT ? [`This session has its name already: WZ_SESSION is "${line(WZ_SESSION, 60)}" and WZ_AGENT is "${line(WZ_AGENT, 60)}". Put neither before a command.`] : []),
    '',
    `Finished: ${done.length} of ${packages.length}${done.length ? `: ${done.slice(0, SHOWN * 3).map(p => p.package).join(', ')}${done.length > SHOWN * 3 ? ' and others' : ''}` : ''}`,
    // Proven is not merged: whoever goes on from the target branch does not have this work.
    ...(waiting.length ? [`Proven, but not on ${target.branch} yet: ${waiting.slice(0, SHOWN).map(p => `${p.package} on ${p.at.ref}`).join(', ')}${waiting.length > SHOWN ? ' and others' : ''}. The owner decides: wz review --page`] : []),
    ...(rest.length ? ['Not finished:', ...some(rest, p => `- ${p.package}${p.title ? ` "${line(p.title, 80)}"` : ''}: ${p.known ?? 'open'}, ${p.proven.have} of ${p.proven.of} criteria proven${p.heldBy ? `, held by session ${line(p.heldBy.session, 60)} on ${p.heldBy.branch}` : ''}${p.next ? `; next: ${line(p.next, 160)}` : ''}`)] : []),
    ...(open.length ? ['Reports and reality differ here. Settle what concerns your work first (wz state):', ...some(open, d => `- ${line(d.message, 220)} [${d.key}]${d.answer === 'owner' ? ' waits for the owner' : ''}`)] : []),
    ...(accepted.strange.length ? [`On ${target.branch} without the owner's yes: ${accepted.strange.length}. wz state lists them`] : []),
    '',
    claims.length ? `Held on this branch (${branch}): ${claims.map(c => `${c.package} by session ${line(c.session, 60)}`).join(', ')}. If that is not your work, ask before you go on.`
      : `Nothing is held on this branch${branch ? ` (${branch})` : ''}. Before you change files of the product: wz claim <package>. Until then such an edit is refused.`,
  ].join('\n');
}

// The packet of the package that is held here, as large as the rest of the room allows.
async function packetHere(at, state, room) {
  const claim = at.claims.find(c => state.packages.get(c.package)?.file);
  if (!claim) return '';
  const place = fs.realpathSync.native(at.root), left = leftIn(state.worktrees.find(w => !w.gone && path.resolve(w.path) === place));
  try {
    const { text } = await packet.build(at, await packet.gather(at, claim.package, at.commit, state, { files: left.files }), { task: `\n\n# Package ${claim.package}`, limit: Math.floor(room / 4) });
    return text;
  } catch (e) {
    if (e.code !== 'PACKAGE_TOO_LARGE') throw e;
    return `\n\nWhat is known about ${claim.package} is too long for this place. Read wz state ${claim.package} and .wizzed/packages/${claim.package}.json`;
  }
}

// The text for a session that begins or goes on with a shortened conversation, or null.
async function start(folder) {
  try {
    if (!await joined(folder)) return null;
    const at = await present(folder), state = await rebuild(at), head = summary(at, shownState(at, state).data).slice(0, ROOM - 500);
    return head + await packetHere(at, state, ROOM - head.length);
  } catch (e) {
    if (!(e instanceof WzError)) throw e;
    // A project that joined, whose state is not known: silence would look as if all were well.
    return `This project is built with Wizzed, but its state could not be worked out: ${line(e.message, 600)}\nDo not take any note for the state. Settle this first: ${words()} state`;
  }
}

// What may change without a claim, because it comes before one: drafts, and the texts in which the owner and a session agree on the work.
const PLACES = ['.wizzed', 'docs/changes', 'docs/plan'];
const isDraft = (p, file) => file === profile.FILE || [...PLACES, behaviour.folderOf(p)].some(place => file.startsWith(`${place}/`));

// Whether a package is held on this branch, by the profile that lies here. This is the usual case, before each edit, so it reads only one file and the claims.
function heldHere(root, branch) {
  let project;
  try { ({ project } = JSON.parse(fs.readFileSync(path.join(root, profile.FILE), 'utf8').replace(/^\uFEFF/, ''))); } catch { return false; }
  return typeof project === 'string' && /^[\w.-]+$/.test(project) && claimsOn(project, branch).length > 0;
}

const existing = place => { let at = place; while (!fs.existsSync(at) && path.dirname(at) !== at) at = path.dirname(at); return at; };
// Why these files may not be changed now, or null. Only files of a project that joined count, wherever the session was started.
async function edit(files) {
  for (const file of files) {
    // The folder decides, and a link leads where it leads. The file itself may not be there yet.
    const near = existing(path.dirname(path.resolve(file))), folder = fs.statSync(near).isDirectory() ? near : path.dirname(near), real = fs.realpathSync.native(folder);
    const [root, branch] = await Promise.all([unless(['NO_REPOSITORY'], repositoryRoot(real)), unless(['NO_BRANCH', 'GIT'], presentBranch(real))]); // Outside a repository the second one only fails.
    if (!root || (branch !== null && heldHere(root, branch))) continue;
    const found = await joined(real);
    if (!found) continue;
    const inside = path.relative(fs.realpathSync.native(root), path.join(real, path.relative(folder, path.resolve(file)))).replaceAll('\\', '/');
    if (inside.startsWith('.git/') || isDraft(found.profile, inside)) continue;
    if (branch !== null && claimsOn(found.profile.project, branch).length) continue;
    // A file that Git ignores is no part of the work.
    if ((await git(['check-ignore', '-q', '--', inside], { cwd: root, accept: [0, 1] })).exitCode === 0) continue;
    return `Wizzed: ${line(inside, 200)} was not changed, because no package is held on ${branch === null ? 'this commit without a branch' : `the branch ${branch}`}. `
      + `Hold the package first, on a branch of its own: ${words()} claim <package>. Is there no package for this work yet? Write it as a draft in .wizzed/packages and let the owner say yes. ${words()} --guide drive shows the way.`;
  }
  return null;
}

// The errors in files that were just changed, or null: also if there is no answer. That one stands in the journal, and the session goes on.
// The session does not wait for it and may edit on. So one question at a time is asked in a project, and a file that changed since is left to the
// call that its newer edit brought.
async function changed(files) {
  const said = [];
  for (const file of files) {
    if (!places.reads(file) || !fs.existsSync(file)) continue;
    const real = fs.realpathSync.native(file), found = await joined(path.dirname(real));
    if (!found) continue;
    const inside = path.relative(fs.realpathSync.native(found.root), real).split(path.sep).join('/');
    if (!(await filesHere(found.root)).has(inside)) continue;
    const written = () => fs.statSync(real, { throwIfNoEntry: false })?.mtimeMs, before = written(), fresh = () => written() === before;
    const answer = await withLock(`${found.profile.project}.early`, async () => fresh() ? places.errorsIn(await present(found.root), [inside], { env: neutral(process.env) }) : null, TURN);
    if (!answer || !fresh()) continue;
    const { data } = answer;
    said.push(...(data.errors ?? []).map(e => `- ${line(`${e.file}:${e.line}`, 200)}  ${line(e.message, 300)}`));
  }
  if (!said.length) return null;
  return [`Wizzed: after this edit the file has ${said.length === 1 ? 'an error' : `${said.length} errors`}. Is the change not finished yet? Then finish it first. Other files were not looked at, and this is no proof.`,
    ...said.slice(0, SHOWN), ...(said.length > SHOWN ? [`- and ${said.length - SHOWN} more: ${words()} check --errors`] : [])].join('\n');
}

const earlyCommand = {
  usage: 'wz early <agent> [--settings]',
  summary: 'Early warning for a session that you start by hand: the agent calls it, gives the event over standard input and gets the state at its start, a refusal of an edit without a claim, or the errors in a file after its edit. --settings prints what belongs into the settings of the project, and writes nothing',
  words: [1, 1],
  options: { settings: { type: 'boolean' } },
  async run({ words: [name], options: { settings } }) {
    const { early } = adapters.get(name);
    if (!early) throw new WzError(EXIT.notReady, 'NO_EARLY_WARNING', `The agent "${name}" offers no early warning`, 'Nothing is lost: without a claim nothing can become ready');
    if (settings) {
      const { file, text } = early.settings();
      return { data: { file, settings: JSON.parse(text) }, text: `Add this to ${file} of the project, beside what stands there already, and merge it into the target branch:\n${text}` };
    }
    const wrong = () => new WzError(EXIT.wrongUse, 'WRONG_USE', 'The agent calls this and gives the event over standard input', this.usage);
    if (process.stdin.isTTY) throw wrong();
    let event; try { event = early.read(await whole(process.stdin)); } catch { throw wrong(); }
    const nothing = { data: { event: event?.kind ?? null, answer: null }, text: '' };
    // A session that wz started has its packet already, and holds its package.
    if (!event || startedByWz(process.env.WZ_SESSION)) return nothing;
    const answer = await { start: () => start(event.folder), edit: () => edit(event.files), changed: () => changed(event.files) }[event.kind]();
    return answer === null ? nothing : { data: { event: event.kind, answer }, text: early.answer(event.kind, answer) };
  },
};

module.exports = { ROOM, start, edit, changed, earlyCommand };
