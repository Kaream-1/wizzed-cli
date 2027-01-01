'use strict';
// A project for the tests of the state (R4-26 to R4-30). Commands run in this process, because starting many programs is slow on Windows.
// Each test file therefore works on one project at a time.
const fs = require('fs'), path = require('path');
const { spawnSync } = require('child_process');
const { tempFolder, environment, git, root } = require('./helpers.js');
const { makeProject, BRANCH } = require('./sample-project.js');
const { envelope, failure } = require('../core/envelope.js');
const { commands } = require('../core/cli.js');
const { readClaim } = require('../core/claim.js');
const evidence = require('../core/evidence.js');
require('./fake-scanner.js'); // wz runs in this process, so the stand-in has to be in it too.

const NAME = 'example-tool', checks = ['unit', 'more', 'third', 'fourth', 'fifth'];
const packageFile = (id, more) => ({ schemaVersion: 1, id, title: `Title of ${id}`, component: 'app', goal: '', exclusions: [], source: null,
  acceptance: [{ id: 'a1', statement: 'works', proof: 'check:unit' }], needs: [], touches: [`${id}/**`], environment: [], size: 'S', priority: 50, approved: true, unattended: false, waitsFor: null, ...more });
const proofs = (...names) => names.map((n, i) => ({ id: `a${i + 1}`, statement: n, proof: n.includes(':') || n === 'owner' ? n : `check:${n}` }));

// `packages`: id → fields that differ from the usual file. They lie on the target branch from the start.
async function stateProject(t, { packages = {}, change = () => {} } = {}) {
  const home = tempFolder(t), cwd = makeProject(tempFolder(t), p => {
    // "unit" fails as long as a file named broken-<something> lies in the project; the others always pass.
    p.checks = checks.map((id, i) => ({ id, purpose: 'behaves', run: [process.execPath, '-e', i ? '' : 'process.exit(require("fs").readdirSync(".").some(f => f.startsWith("broken-")) ? 1 : 0)'], cwd: '.', when: i ? ['nothing/**'] : ['**'], needs: [], stage: 'fast', timeoutSeconds: 60 }));
    p.needs = {}; p.facts.regulated = 'no'; delete p.impact; delete p.documents; delete p.entryPoints; change(p);
  });
  const own = environment(home), before = { ...process.env };
  for (const name of Object.keys(process.env)) if (!(name in own)) delete process.env[name];
  Object.assign(process.env, own);
  t.after(() => { for (const name of Object.keys(process.env)) if (!(name in before)) delete process.env[name]; Object.assign(process.env, before); });

  const at = (...parts) => path.join(home, '.wizzed', ...parts), g = (...words) => git(cwd, ...words);
  const write = files => { for (const [file, text] of Object.entries(files)) { const to = path.join(cwd, file); if (text === null) fs.rmSync(to); else { fs.mkdirSync(path.dirname(to), { recursive: true }); fs.writeFileSync(to, text); } } };
  const commit = (files, message = 'step') => { write(files); g('add', '-A'); g('commit', '-qm', message); return g('rev-parse', 'HEAD'); };
  const packageFiles = list => Object.fromEntries(Object.entries(list).map(([id, more]) => [`.wizzed/packages/${id}.json`, JSON.stringify(packageFile(id, more), null, 2)]));
  // Runs a command as wz does, and gives its envelope. A person has no session.
  async function wz(session, name, ...words) {
    for (const v of ['WZ_SESSION', 'WZ_AGENT']) delete process.env[v];
    if (session) Object.assign(process.env, { WZ_SESSION: session, WZ_AGENT: 'any' });
    const options = {}, rest = [];
    for (let i = 0; i < words.length; i++) if (['--answer', '--objective', '--reason', '--reviewer', '--lesson', '--proof'].includes(words[i])) options[words[i].slice(2)] = words[++i]; else if (words[i].startsWith('--')) options[words[i].slice(2)] = true; else rest.push(words[i]);
    try { const r = await commands[name].run({ words: rest, options, cwd }); return { ...envelope(name, r), text: r.text }; } catch (e) { const r = failure(name, e); if (r.exitCode === 5) throw e; return r; }
  }
  const ok = r => { if (r.exitCode) throw new Error(JSON.stringify(r.errors, null, 2)); return r; };
  // Evidence of a clean copy for the present commit, without running anything.
  async function prove(id, names = ['unit'], result = 'passed') {
    const claim = readClaim(NAME, id), sha = g('rev-parse', 'HEAD');
    for (const check of names) await evidence.write(claim, { check, purpose: 'behaves', stage: 'fast', result, reason: null, exitCode: result === 'passed' ? 0 : 1, durationMs: 1, log: null },
      { commit: sha, profileCommit: g('rev-parse', 'main'), ranIn: 'clean_copy', newTests: null, model: null });
    return sha;
  }
  // The usual way of a package: own branch, claim, commit, evidence, release and merge into the target.
  async function work(id, { files = { [`${id}/a.txt`]: `${id}\n` }, message = `Work on ${id}`, names = ['unit'], release = true, merge = true, from = 'main', session = `s-${id}` } = {}) {
    const branch = `wz/${id}/1`;
    g('checkout', '-q', '-b', branch, from);
    ok(await wz(session, 'claim', id));
    const sha = commit(files, message);
    if (names) await prove(id, names);
    if (release) ok(await wz(session, 'claim', id, '--release'));
    if (merge) { g('checkout', '-q', 'main'); g('merge', '-q', '--no-ff', '-m', `Merge ${id}`, branch); }
    return { branch, sha };
  }
  // Does something in a wz that is then gone, such as one that lost power.
  const inOtherProcess = code => { const r = spawnSync(process.execPath, ['-e', code], { cwd: root, encoding: 'utf8', env: process.env, windowsHide: true }); if (r.status) throw new Error(r.stderr); };
  const handoff = (id, text) => { fs.mkdirSync(at('records', 'handoff', NAME), { recursive: true }); fs.writeFileSync(at('records', 'handoff', NAME, `${id}.md`), text); };
  const known = r => Object.fromEntries(r.data.packages.map(p => [p.package, p.known])), kinds = r => r.data.differences.map(d => `${d.kind} ${d.package ?? '-'}`).sort();

  g('checkout', '-q', 'main'); g('branch', '-qD', BRANCH);
  if (Object.keys(packages).length) commit(packageFiles(packages), 'packages');
  return { home, cwd, at, git: g, write, commit, packageFiles, wz, ok, prove, work, handoff, inOtherProcess, known, kinds };
}

module.exports = { stateProject, proofs, NAME };
