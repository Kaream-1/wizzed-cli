'use strict';
// Several devices on this computer: each has its own user profile and its own clone of one project. The project and the coordination
// repository are bare repositories in one folder.
const fs = require('fs'), path = require('path');
const { tempFolder, startWz, git, copyTree } = require('./helpers.js');
const { makeProject } = require('./sample-project.js');

const NAME = 'p-1', BRANCH = `refs/heads/claims/example-tool/${NAME}`;
const before = ['-r', path.join(__dirname, 'other-clock.js'), '-r', path.join(__dirname, 'fake-scanner.js')];

function makeDevices(t, names, { change } = {}) {
  const folder = tempFolder(t), bare = name => path.join(folder, name), first = makeProject(path.join(folder, 'first'), change);
  git(first, 'checkout', '-q', 'main');
  git(folder, 'clone', '-q', '--bare', first, bare('project.git'));
  git(bare('project.git'), 'symbolic-ref', 'HEAD', 'refs/heads/main');
  for (const b of git(bare('project.git'), 'for-each-ref', '--format=%(refname)', 'refs/heads').split('\n').filter(b => b !== 'refs/heads/main')) git(bare('project.git'), 'update-ref', '-d', b);
  git(folder, 'init', '-q', '--bare', '--template=', bare('coordination.git'));
  const devices = names.map(name => {
    const home = path.join(folder, `home ${name}`), cwd = path.join(folder, `work ${name}`);
    fs.mkdirSync(path.join(home, '.wizzed'), { recursive: true });
    git(folder, 'clone', '-q', bare('project.git'), cwd);
    fs.writeFileSync(path.join(home, '.wizzed', 'config.json'), JSON.stringify({ schemaVersion: 1, device: name, projects: [], coordination: { repository: bare('coordination.git') } }));
    return { name, home, cwd, async wz(words, env = {}, at = cwd) {
      const r = await startWz([...words, '--json'], { cwd: at, home, before, env: { WZ_SESSION: `session-${name}`, WZ_AGENT: 'any', ...env } });
      try { return { ...JSON.parse(r.stdout), codes: JSON.parse(r.stdout).errors.map(e => e.code) }; } catch { throw new Error(`${words.join(' ')}: ${r.stdout}${r.stderr}`); }
    } };
  });
  const there = () => { try { return JSON.parse(git(bare('coordination.git'), 'show', `${BRANCH}:claim.json`)); } catch { return null; } };
  return { folder, bare, devices, there };
}
module.exports = { NAME, BRANCH, makeDevices, before };
