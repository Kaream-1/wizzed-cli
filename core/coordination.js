'use strict';
// The coordination repository (Spec 04, section 3.2): a repository that several devices share. Each thing in it is one branch with one
// file, and a push that names the expected commit decides who was first. This file only carries; shared-claim.js knows what a claim is.
const fs = require('fs'), path = require('path');
const { createHash, randomBytes } = require('crypto');
const { EXIT, WzError } = require('./envelope.js');
const { home, load } = require('./config.js');
const { withoutPlaces } = require('./git.js');
const { start } = require('./process.js');

const LIMIT = 30_000; // For one question to the other side. After it nobody knows how it ended.
const SETTINGS = ['-c', 'core.hooksPath=/dev/null', '-c', 'credential.interactive=false', '-c', 'maintenance.auto=false', '-c', 'gc.auto=0'];
const WHO = { GIT_AUTHOR_NAME: 'wz', GIT_AUTHOR_EMAIL: 'wz@localhost', GIT_COMMITTER_NAME: 'wz', GIT_COMMITTER_EMAIL: 'wz@localhost' };

// The address in the device settings, or null: then this device works alone, as in Phase 1.
function address() {
  const given = load()?.coordination?.repository ?? null;
  if (given?.startsWith('-') || /^[a-z][a-z0-9+.-]*:\/\/[^/@]*:[^/@]*@/i.test(given ?? '')) {
    throw new WzError(EXIT.wrongUse, 'WRONG_ADDRESS', 'The address of the coordination repository starts with "-" or holds a password', 'Take it out of config.json, and let Git keep the password');
  }
  return given;
}

// Runs Git: { exitCode, stdout, stderr }. exitCode is null if it gave no answer in time. Then nobody waits for what it started: a program
// that it left behind may even finish its work, and that is why the outcome counts as unknown.
function ask(words, { cwd, input = '' }) {
  return new Promise((resolve, reject) => {
    const env = { ...withoutPlaces(process.env), ...WHO, GIT_TERMINAL_PROMPT: '0', LC_ALL: 'C' }, out = { stdout: '', stderr: '' };
    const child = start(['git', ...SETTINGS, ...words], { cwd, env, stdio: ['pipe', 'pipe', 'pipe'] });
    const end = exitCode => { clearTimeout(timer); resolve({ exitCode, ...out }); };
    const timer = setTimeout(() => { child.kill(); for (const s of child.stdio) s.destroy(); child.unref(); out.stderr += `no answer in ${LIMIT / 1000} seconds`; end(null); }, LIMIT);
    for (const s of ['stdout', 'stderr']) child[s].setEncoding('utf8').on('data', d => { out[s] += d; });
    child.stdin.on('error', () => {}).end(input);
    child.on('error', e => { clearTimeout(timer); reject(new WzError(EXIT.outside, 'CANNOT_START', `Git could not be started: ${e.message}`)); }).on('close', end);
  });
}
const lastLine = r => r.stderr.trim().split('\n').at(-1) || `Git ended with ${r.exitCode}`;
async function local(words, options) {
  const r = await ask(words, options);
  if (r.exitCode !== 0) throw new WzError(EXIT.outside, 'GIT', `git ${words[0]} failed in ${options.cwd}: ${lastLine(r)}`);
  return r.stdout.trim();
}
const unreachable = r => new WzError(EXIT.outside, 'COORDINATION_UNREACHABLE', `The coordination repository gave no answer: ${lastLine(r)}`, 'Nothing was changed there. Try again with a network connection');

// The place on this device where Git keeps what it sends and fetches. It holds no branch, so several wz never wait for each other.
async function store(where) {
  const place = home('coordination', `${createHash('sha256').update(where).digest('hex').slice(0, 16)}.git`);
  if (fs.existsSync(place)) return place;
  const draft = `${place}.${randomBytes(8).toString('hex')}.tmp`;
  fs.mkdirSync(draft, { recursive: true });
  try {
    await local(['init', '--quiet', '--bare', '--template='], { cwd: draft });
    try { fs.renameSync(draft, place); } catch (e) { if (!fs.existsSync(place)) throw e; } // Another wz was faster.
  } finally { fs.rmSync(draft, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 }); }
  return place;
}

// What a branch holds there: { sha, text }, both null if there is no such branch. Throws if there is no answer: that is never "nothing".
async function read(where, branch, file) {
  const cwd = await store(where), ref = `refs/heads/${branch}`;
  for (let round = 1; ; round++) {
    const listed = await ask(['ls-remote', '--', where, ref], { cwd });
    if (listed.exitCode !== 0) throw unreachable(listed);
    const sha = listed.stdout.split('\n').map(l => l.split('\t')).find(([, name]) => name === ref)?.[0];
    if (!sha) return { sha: null, text: null };
    const known = () => ask(['cat-file', 'blob', `${sha}:${file}`], { cwd });
    let found = await known();
    if (found.exitCode !== 0) {
      const fetched = await ask(['fetch', '--quiet', '--no-tags', '--no-write-fetch-head', '--', where, ref], { cwd });
      found = await known();
      // It can have changed or gone between the two questions. Then the first one is asked again.
      if (found.exitCode !== 0 && round >= 5) throw fetched.exitCode !== 0 ? unreachable(fetched) : new WzError(EXIT.outside, 'COORDINATION_DAMAGED', `The branch ${branch} of the coordination repository holds no ${file}`, 'Look at it there. wz takes it neither as held nor as free');
    }
    if (found.exitCode === 0) return { sha, text: found.stdout };
  }
}

// A commit without a past that holds only this file. Nobody sees it before `push`.
async function commit(where, file, text, message) {
  const cwd = await store(where), blob = await local(['hash-object', '-w', '--stdin'], { cwd, input: text });
  const tree = await local(['mktree'], { cwd, input: `100644 blob ${blob}\t${file}\n` });
  return local(['commit-tree', tree, '-m', message], { cwd });
}

// A Git host makes the first branch of an empty repository its main one, and then nobody can delete that one. So a claim must never be the
// first: this device looks once, before the first thing that it sends, and gives an empty repository a branch of its own. Returns null, or why nobody knows.
const FIRST = 'refs/heads/main', ABOUT = '# Coordination\n\n`wz` keeps here who holds what, one branch for each thing. This branch only has to be there.\n';
async function prepare(where, cwd) {
  const mark = path.join(cwd, 'prepared');
  if (fs.existsSync(mark)) return null;
  for (let round = 1, sha; ; round++) {
    const listed = await ask(['ls-remote', '--', where, 'HEAD', FIRST], { cwd });
    if (listed.exitCode !== 0) return lastLine(listed);
    if (listed.stdout.trim()) { fs.writeFileSync(mark, ''); return null; }
    if (round > 1) return 'it is empty, and takes no first branch';
    sha = await commit(where, 'README.md', ABOUT, 'Start');
    await send(cwd, where, FIRST, sha, null); // Whatever it answers, also if another device was faster: the next look decides.
  }
}

// Sets a branch to a commit, or deletes it with `sha` null, if it still is at `expected` (null: if there is none).
// { state: "done", "refused" or "unknown", reason }. "refused": the other side said no, and nothing changed. "unknown": it may have happened.
async function push(where, branch, sha, expected) {
  const cwd = await store(where), open = sha && await prepare(where, cwd);
  return open ? { state: 'unknown', reason: open } : send(cwd, where, `refs/heads/${branch}`, sha, expected);
}
async function send(cwd, where, ref, sha, expected) {
  const r = await ask(['push', '--porcelain', '--no-verify', '--no-follow-tags', `--force-with-lease=${ref}:${expected ?? ''}`, '--', where, `${sha ?? ''}:${ref}`], { cwd });
  if (r.exitCode === 0) return { state: 'done', reason: null };
  const no = r.stdout.split('\n').find(l => /^!\t.*\t\[(remote )?rejected\]/.test(l));
  return no ? { state: 'refused', reason: no.split('\t')[2] } : { state: 'unknown', reason: lastLine(r) };
}

module.exports = { address, read, commit, push };
