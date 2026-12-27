'use strict';
// A project of sample-project.js with one committed change on its own branch and a claim of session "one" for p-1.
const fs = require('fs'), path = require('path');
const { tempFolder, startWz, git, filesIn } = require('./helpers.js');
const { makeProject, BRANCH } = require('./sample-project.js');
const { takeClaim } = require('../core/claim.js');

const SCANNER = ['-r', path.join(__dirname, 'fake-scanner.js')];
const SESSION = { WZ_SESSION: 'one', WZ_AGENT: 'any' };
// The claim of `wz claim`, without starting a program for it. TE1-02 tests the command.
function claimHere(home, branch) {
  const before = { HOME: process.env.HOME, USERPROFILE: process.env.USERPROFILE };
  Object.assign(process.env, { HOME: home, USERPROFILE: home });
  try { takeClaim({ project: 'example-tool', package: 'p-1', device: 'test', agent: SESSION.WZ_AGENT, session: SESSION.WZ_SESSION, branch }); } finally {
    for (const [name, value] of Object.entries(before)) if (value === undefined) delete process.env[name]; else process.env[name] = value;
  }
}

// A check that runs a line of code.
const node = (id, js, more) => ({ id, purpose: 'behaves', run: [process.execPath, '-e', js], cwd: '.', when: ['**'], needs: [], stage: 'fast', timeoutSeconds: 60, ...more });

// Documentation and kinds of proof are not the subject of these projects; T1-30 to T1-32 and T2-43 name some.
const leftOut = Object.keys(require('../schema/defaults.json').documentation.kinds).map(kind => ({ kind, reason: 'Not the subject of this test' }));
const notProven = require('../schema/defaults.json').proof.expected.map(purpose => ({ purpose, reason: 'Not the subject of this test' }));

function claimedNow(t, checks, { change = () => {}, files = { 'src.txt': 'new\n' }, claim = true, before = SCANNER } = {}) {
  const home = tempFolder(t), cwd = makeProject(tempFolder(t), (p, at) => { p.checks = checks; p.needs = {}; p.facts.regulated = 'no'; delete p.impact; delete p.documents; delete p.entryPoints; for (const x of p.components) { x.documentsLeftOut = leftOut; x.checksLeftOut = notProven; } change(p, at); });
  const write = more => { for (const [file, text] of Object.entries(more)) if (text === null) fs.rmSync(path.join(cwd, file)); else { fs.mkdirSync(path.dirname(path.join(cwd, file)), { recursive: true }); fs.writeFileSync(path.join(cwd, file), text); } };
  const commit = more => { write(more); git(cwd, 'add', '-A'); git(cwd, 'commit', '-qm', 'step'); return git(cwd, 'rev-parse', 'HEAD'); };
  const wz = async (words, env = SESSION) => { const r = await startWz([...words, '--json'], { cwd, home, env, before }); return { ...JSON.parse(r.stdout), exitCode: r.exitCode }; };
  // Without those of Wizzed's two scans, which a final check adds.
  const allRecords = () => { const place = path.join(home, '.wizzed', 'records', 'evidence'); return fs.existsSync(place) ? filesIn(place) : []; };
  const records = () => allRecords().filter(f => !/^[0-9a-f]+-wz\.(secrets|weaknesses)-/.test(path.basename(f)));
  const first = commit(files);
  if (claim) claimHere(home, BRANCH);
  return {
    home, cwd, write, commit, wz, records, allRecords, first,
    read: () => records().map(f => JSON.parse(fs.readFileSync(f, 'utf8'))),
    final: env => wz(['check', '--final'], env), status: env => wz(['check', '--status'], env),
    codes: r => r.errors.map(e => e.code),
  };
}

const claimed = async (...all) => claimedNow(...all);

module.exports = { claimed, claimedNow, node, SESSION, SCANNER };
