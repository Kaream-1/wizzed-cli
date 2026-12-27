'use strict';
// The CI of a project (Spec 01, section 7): the run of `wz check --ci`, and what the CI said about a commit (R2-22, R2-23).
// Which CI it is, nothing here knows: the profile names the command that tells its result.
const fs = require('fs'), path = require('path');
const { newClaimId } = require('./claim.js');
const { scratch } = require('./copy.js');
const { EXIT, WzError } = require('./envelope.js');
const engines = require('./engines.js');
const evidence = require('./evidence.js');
const { readObjects } = require('./git.js');
const packages = require('./packages.js');
const { matches } = require('./paths.js');
const { capture } = require('./process.js');

const LIMIT = 60_000, AGENT = 'ci', UNKNOWN = 'unknown', TOOL = '.wizzed/tool/**';
const FILE = /^\.wizzed\/packages\/([^/]+)\.json$/, BRANCH = /^wz\/([^/]+)(?:\/|$)/;

// Whose work a commit is. In CI nobody holds a package, so the branch says it, or else the one package file that the change touches.
function packageOf(branch, paths) {
  const named = branch?.match(BRANCH)?.[1], touched = paths.map(p => p.match(FILE)?.[1]).filter(Boolean);
  return [named, touched.length === 1 ? touched[0] : null].find(n => n && packages.isId(n)) ?? null;
}

// Keeps each record as one line of a file, which the CI passes on. It only adds, so it can destroy nothing.
function keeper({ project, name, file, at }) {
  const holder = { project, package: name ?? UNKNOWN, claimId: newClaimId(), agent: AGENT };
  fs.mkdirSync(path.dirname(file), { recursive: true });
  return (result, more) => fs.appendFileSync(file, `${evidence.make(holder, result, { ...at, ...more, ranIn: 'clean_copy', model: null, ci: true }).text}\n`);
}

const STATES = { 0: 'passed', 1: 'failed', 4: 'pending' };

// What the CI says about a commit: { state: "passed", "failed", "pending" or "unknown", message }, or null if the profile names no CI.
// The branch that is being judged must not answer for the CI: a file that the command names is taken from the target branch.
async function ask({ root, profile, target, commit }) {
  if (!profile.ci.status) return null;
  const [program, ...rest] = profile.ci.status, unknown = message => ({ state: 'unknown', message }), place = await scratch(), stop = AbortSignal.timeout(LIMIT);
  try {
    const all = [program, ...rest], files = await readObjects(root, all.map(w => `${target.commit}:${w}`));
    const words = all.map((word, i) => {
      if (files[i]?.type === 'blob') {
        const file = path.join(place.root, String(i), path.basename(word));
        fs.mkdirSync(path.dirname(file)); fs.writeFileSync(file, files[i].data, { mode: 0o755 });
        return file;
      }
      if (word.includes('/') && !path.isAbsolute(word) && fs.existsSync(path.join(root, word))) throw new WzError(EXIT.notReady, 'CI_UNKNOWN', `${word} is not on ${target.branch}`);
      return word.replaceAll('{commit}', commit);
    });
    // The runtime of wz itself, with the settings of the user: the command needs them to ask the CI. So no other runtime is needed.
    const own = words[0] === engines.PREFIX + engines.RUNTIME;
    const { words: started, env } = own ? { words: [process.execPath, ...words.slice(1)], env: process.env } : await engines.command(words, process.env);
    const { exitCode, stdout, stderr } = await capture(started, { cwd: root, env, signal: stop, killSignal: 'SIGKILL' });
    const said = (stdout.trim() || stderr.trim()).split(/\r?\n/).at(-1).slice(0, 300);
    return STATES[exitCode] ? { state: STATES[exitCode], message: said } : unknown(said || `the command ended with ${exitCode}`);
  } catch (e) {
    if (stop.aborted) return unknown(`no answer within ${LIMIT / 1000} seconds`);
    if (e instanceof WzError) return unknown(e.message);
    throw e;
  } finally { place.remove(); }
}

const OVERRULED = ['failed', 'unstable', 'not_run'];

// The evidence of this device beside the answer of the CI, which wins (R2-23). `found` is that of evidence.verdict. A CI that the change
// itself alters proves nothing against a failure here. { found, overruled: [check], warnings }
function compare(found, ci, { profile, changed }) {
  const same = { found, overruled: [], warnings: [] };
  if (!ci) return same;
  const differs = message => ({ code: 'CI_DIFFERS', message, hint: 'Look for what is different there: the system, a program, a file that is not committed' });
  if (ci.state === 'pending') return { ...same, warnings: [{ code: 'CI_PENDING', message: `The CI has not finished with this commit${ci.message && `: ${ci.message}`}` }] };
  if (ci.state === 'unknown') return { ...same, warnings: [{ code: 'CI_UNKNOWN', message: `What the CI says about this commit is not known: ${ci.message}` }] };
  if (ci.state === 'failed') {
    const error = { code: 'CI_FAILED', message: `The CI failed for this commit${ci.message && `: ${ci.message}`}`, hint: null };
    return { found: { ...found, ready: false, errors: [...found.errors, error], exitCode: EXIT.problems }, overruled: [], warnings: found.ready ? [differs('Every check passed here, but not in the CI. The CI counts')] : [] };
  }
  // The CI may have passed before the end date of a known finding. After it the finding counts here (R2-33).
  const other = found.checks.filter(c => OVERRULED.includes(c.state) && !c.ended), names = other.map(c => `${c.check} (${c.state})`).join(', ');
  if (!other.length) return same;
  if (changed.some(p => [...profile.ci.paths, TOOL].some(x => matches(x, p)))) return { ...same, warnings: [differs(`The CI passed, but not here: ${names}. The change alters the CI, so its answer does not count against that`)] };
  const overruled = other.map(c => c.check), errors = found.errors.filter(e => !overruled.includes(e.check));
  return {
    found: { ready: !errors.length, errors, exitCode: errors.length ? EXIT.notReady : EXIT.done, checks: found.checks.map(c => overruled.includes(c.check) ? { ...c, state: 'passed', reason: null, here: c.state } : c) },
    overruled, warnings: [differs(`The CI passed, but not here: ${names}. The CI counts`)],
  };
}

module.exports = { packageOf, keeper, ask, compare };
