'use strict';
// What the tests of the documentation share: files on the target branch, and one check of wz run at two commits without a whole final check.
const fs = require('fs'), path = require('path');
const { tempFolder, git } = require('./helpers.js');
const documents = require('../core/documents.js');
const { controller } = require('../core/process-tree.js');

const put = (folder, files) => { for (const [file, text] of Object.entries(files)) { const to = path.join(folder, file); if (text === null) fs.rmSync(to); else { fs.mkdirSync(path.dirname(to), { recursive: true }); fs.writeFileSync(to, text); } } };

// A repository in which each call of commit() writes files, and run() looks at a commit compared with another one. Checks that start programs
// work in a clone. It and the controller are made once, because starting programs is slow on Windows.
function repository(t) {
  const cwd = tempFolder(t), log = path.join(tempFolder(t), 'log');
  let place = null;
  git(cwd, 'init', '-q', '-b', 'main', '--template=');
  const commit = files => { put(cwd, files); git(cwd, 'add', '-A'); git(cwd, 'commit', '-q', '--allow-empty', '-m', 'step'); return git(cwd, 'rev-parse', 'HEAD'); };
  const check = (id, profile, base, commit) => documents.checks(profile, { commit, base }).find(c => c.id === id);
  const links = async (profile, base, commit) => check('wz.links', profile, base, commit).work({ root: cwd, log });
  async function run(id, profile, base, commit) {
    if (!place) {
      const root = path.join(tempFolder(t), 'copy'), control = await controller();
      t.after(() => control.close());
      git(cwd, 'clone', '-q', '--shared', '-c', 'core.autocrlf=false', cwd, root); // Whatever this computer says about line ends.
      place = { root, control, env: process.env, log };
    }
    git(place.root, 'fetch', '-q', 'origin'); git(place.root, 'checkout', '-q', '--detach', commit);
    const r = await check(id, profile, base, commit).work(place);
    return { ...r, left: git(place.root, 'status', '--porcelain'), at: git(place.root, 'rev-parse', 'HEAD') };
  }
  return { cwd, commit, links, run };
}

module.exports = { put, repository };
