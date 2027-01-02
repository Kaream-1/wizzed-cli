'use strict';
// New and changed tests on the code from before the change (R2-37; Spec 01, section 5.8). A test that passes there too does not show that
// the change works. This is a report: it stops nothing and raises no class, because a refactoring rightly passes on the old code.
const fs = require('fs'), path = require('path');
const { hash } = require('crypto');
const { WzError } = require('./envelope.js');
const { atCommit, cleanCopy } = require('./copy.js');
const { matches } = require('./paths.js');
const journeys = require('./journeys.js');

const { prepares: PREPARES } = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'schema', 'defaults.json'), 'utf8')).proof;
const PURPOSE = 'behaves', KIND = 'passes_on_old_code';
const some = (patterns, file) => (patterns ?? []).some(p => matches(p, file));
const shown = list => list.length > 3 ? `${list.slice(0, 3).join(', ')} and ${list.length - 3} more` : list.join(', ');

// The new and changed tests among the paths of a change: [{ path, blob }]. `files` is the tree of the commit, so a deleted test does not count.
const testsIn = (profile, files, paths) => paths.filter(p => (some(profile.tests?.paths, p) || journeys.isList(profile, p)) && files.has(p)).map(p => ({ path: p, blob: files.get(p).blob }));

// Tested code that changed although no test did: the changed files outside the tests that start a check of behaviour.
const untested = (profile, paths, tests) => tests.some(t => !journeys.isList(profile, t.path)) ? [] : paths.filter(p => !some(profile.tests?.paths, p) && !journeys.isList(profile, p) && profile.checks.some(c => c.purpose === PURPOSE && some(c.when, p)));

// Tries the new tests on the old code, one check at a time, in a clean copy of `base` that gets only these tests.
//   run(checks, options)   runs checks as runChecks does      failedBefore(check)   whether evidence says that the old code failed it already
// { results, attempt(result, options), remove }. attempt gives the value of the field newTestsOnOldCode for the check of this result.
function onOldCode({ root, base, commit, tests, checks }, { run, failedBefore }) {
  const results = [], prepared = new Set();
  let copy = null, stuck = null;

  // What installs and builds before this check in the profile runs here too. Without it every test would fail on the old code, for
  // the wrong reason, and that would look like the good case.
  async function prepare(c, options, go) {
    for (const p of checks.slice(0, checks.indexOf(c)).filter(x => PREPARES.includes(x.purpose))) {
      if (stuck || prepared.has(p)) continue;
      prepared.add(p);
      const [r] = await go([p]);
      if (r.result === 'passed') continue;
      // The new tests may be what does not fit the old code. Then the same works without them.
      const alone = r.result === 'failed' && r.exitCode !== null
        && (await atCommit(copy.root, copy.commit, base, () => run([p], { ...options, root: copy.root, env: copy.env }))).results[0].result === 'passed';
      stuck = alone ? { value: 'failed', message: `${p.id} fails there with the new tests`, log: r.log } : { value: 'not_run', message: `${p.id} does not work on the old code: ${r.message}`, log: r.log };
    }
  }

  async function look(c, options) {
    if (await failedBefore(c)) return { value: 'not_run', message: 'the old code had failed this check before', log: null };
    copy ??= await cleanCopy(root, base, options.signal, { from: commit, files: tests.map(t => t.path) });
    const go = async list => (await run(list, { ...options, root: copy.root, env: copy.env, after: async () => { await copy.restore(); await options.held?.restore?.(copy.root); } })).results;
    await prepare(c, options, go);
    if (stuck) return stuck;
    const [r] = await go([c]);
    // Only a program that ended by itself says something about the tests.
    return { value: r.result === 'failed' && r.exitCode === null ? 'not_run' : r.result, message: r.message, log: r.log };
  }

  return {
    results,
    async attempt(result, options) {
      const c = checks.find(x => x.id === result.check);
      if (!tests.length || c?.purpose !== PURPOSE) return null;
      const began = performance.now();
      let found;
      try {
        found = result.result === 'passed' ? await look(c, options) : { value: 'not_run', message: 'it did not pass with the change', log: null };
      } catch (e) {
        // Nothing here may cost the evidence of the check itself.
        if (!(e instanceof WzError) && !e.syscall) throw e;
        found = { value: 'not_run', message: e.message, log: null };
      }
      results.push({ check: c.id, newTestsOnOldCode: found.value, message: found.message, durationMs: Math.round(performance.now() - began), log: found.log });
      return found.value;
    },
    remove: () => copy?.remove(),
  };
}

// What to report for these results or records of a commit: { passed: [{ key, kind, check, files, message }], notTried: [{ check, message }] }
// The key belongs to the check and to these tests, so a reason stays while other files change.
function reports(tests, list) {
  const by = Map.groupBy(list.filter(r => r.newTestsOnOldCode !== null), r => r.check), files = tests.map(t => t.path), passed = [], notTried = [];
  for (const [check, all] of by) {
    const has = value => all.find(r => r.newTestsOnOldCode === value);
    if (has('passed')) passed.push({ key: `${KIND}-${hash('sha256', [check, ...tests.flatMap(t => [t.path, t.blob])].join('\n')).slice(0, 12)}`, kind: KIND, check, files,
      message: `${check} also passes on the code from before the change, with the new or changed tests (${shown(files)})` });
    else if (!has('failed')) notTried.push({ check, message: has('not_run').message ?? null });
  }
  return { passed, notTried };
}

const notTriedNotes = list => list.map(({ check, message }) => ({ code: 'OLD_CODE_NOT_TRIED', message: `The new tests could not be tried on the old code with ${check}${message ? `: ${message}` : ''}` }));
const untestedNotes = list => list.length ? [{ code: 'CODE_WITHOUT_TEST', message: `Tested code changed without a new or changed test: ${shown(list)}` }] : [];

const lines = results => results.filter(r => r.newTestsOnOldCode === 'failed').map(r => `New tests on the old code: ${r.check} fails there, as it should  ${(r.durationMs / 1000).toFixed(1)} s`);

module.exports = { testsIn, untested, onOldCode, reports, notTriedNotes, untestedNotes, lines };
