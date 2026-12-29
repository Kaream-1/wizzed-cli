'use strict';
// A project of state-project.js with a remote repository on this computer and the stand-in for an agent, for the tests of `wz run`.
const fs = require('fs'), path = require('path');
const { tempFolder, startWz, git } = require('./helpers.js');
const { fakeAgent, acceptBans } = require('./fake-agent.js');
const { stateProject, NAME } = require('./state-project.js');
const { SCANNER } = require('./claimed-project.js');
const terminal = require('../core/terminal.js');
const journal = require('../core/journal.js');

// `work`: what the sessions do, see run-session.js. `agent`: more for the plan of the stand-in.
async function runProject(t, { packages = { 'p-1': {} }, work = [{ files: { 'p-1/a.txt': 'one\n' } }], agent: more = {}, remote = true, change } = {}) {
  // A test that fails can leave its run at work in this process. The end of its session would then end the programs of the next tests too, such as
  // Git: on Windows wz stops everything that came out of its process. So a run ends here, with the first thing that is done after a test.
  const works = new Set(), endRuns = async () => {
    for (const last = Date.now() + 90_000; works.size; await new Promise(r => setTimeout(r, 200))) { if (Date.now() > last) throw new Error('A run of this test does not end'); process.emit('SIGINT'); }
  };
  // Only a test that fails says how its sessions ended: that stands nowhere else. It comes before the folders are removed.
  let at = null;
  t.after(async () => {
    await endRuns();
    const end = file => { try { return fs.readFileSync(file, 'utf8').trim().slice(-700); } catch { return 'no such file'; } };
    if (t.passed === false && at && fs.existsSync(at)) for (const id of fs.readdirSync(at)) t.diagnostic(`session ${id}\n  output: ${end(path.join(at, id, 'output.jsonl'))}\n  errors: ${end(path.join(at, id, 'errors.txt'))}`);
  });
  const agent = fakeAgent(t), p = await stateProject(t, { packages, change }), bare = path.join(tempFolder(t), 'remote.git');
  acceptBans(p.home, []);
  at = p.at('state', 'sessions');
  if (remote) {
    git(p.home, 'init', '-q', '--bare', '--template=', '-b', 'main', bare);
    git(bare, 'config', 'core.logAllRefUpdates', 'true');
    p.git('remote', 'add', 'origin', bare); p.git('push', '-q', 'origin', 'main'); p.git('remote', 'set-head', 'origin', 'main');
  }
  const does = (...list) => fs.writeFileSync(path.join(agent.folder, 'work.json'), JSON.stringify(list));
  const be = next => agent.be({ auto: true, ...next, session: { run: require.resolve('./run-session.js'), ...next.session } });
  does(...work); be(more);
  // In this process somebody sits at the terminal and says yes.
  const { required, agrees, tell } = terminal, asked = [], person = { says: true };
  Object.assign(terminal, { required() {}, agrees: async () => person.says, tell: text => asked.push(text) });
  t.after(() => Object.assign(terminal, { required, agrees, tell }));
  const entries = async (name = 'p-1') => (await journal.readAll(NAME)).filter(j => j.package === name).sort((a, b) => a.entries[0].at < b.entries[0].at ? -1 : 1).flatMap(j => j.entries);
  const wz = (...words) => { const one = p.wz(...words), done = () => works.delete(one); works.add(one); one.then(done, done); return one; };
  return {
    ...p, wz, agent, bare, does, be, person, asked, entries,
    run: (name = 'p-1', how = '--watch') => wz(null, 'run', name, how),
    // The real program, with a person that test/person.js plays.
    runApart: (env = {}, name = 'p-1') => startWz(['run', name, '--watch', '--json'], { cwd: p.cwd, home: p.home, env: { PATH: process.env.PATH, ...env }, before: [...SCANNER, '-r', path.join(__dirname, 'person.js')] }),
    remoteHead: branch => { try { return git(bare, 'rev-parse', '--verify', '--quiet', `refs/heads/${branch}`); } catch { return null; } },
    remoteBranches: () => git(bare, 'for-each-ref', '--format=%(refname:short)', 'refs/heads').split('\n').filter(b => b !== 'main'),
    pushes: branch => git(bare, 'reflog', 'show', '--format=%H', `refs/heads/${branch}`).split('\n').length,
    handoffOf: (name = 'p-1') => fs.readFileSync(p.at('records', 'handoff', NAME, `${name}.md`), 'utf8'),
    said: () => JSON.parse(fs.readFileSync(path.join(agent.folder, 'said.json'), 'utf8')),
    claimed: (name = 'p-1') => fs.existsSync(p.at('state', 'claims', NAME, `${name}.json`)),
  };
}
module.exports = { runProject, NAME };
