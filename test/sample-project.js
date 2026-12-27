'use strict';
// Makes a small project with a valid profile, one commit and an own branch in the given folder.
// Git builds it once per test file; after that it is copied, because starting programs is slow on Windows.
const fs = require('fs'), os = require('os'), path = require('path');
const { copyTree, git } = require('./helpers.js');
const sample = require('./sample-profile.js');

const BRANCH = 'wz/täst';
let model;
function buildModel() {
  model = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'wz-model-')));
  process.on('exit', () => fs.rmSync(model, { recursive: true, force: true }));
  git(model, 'init', '-q', '-b', 'main', '--template=');
  fs.writeFileSync(path.join(model, 'wizzed.json'), JSON.stringify(sample(), null, 2));
  // The documents that the sample profile names.
  for (const file of ['README.md', 'docs/guide/first.md']) { fs.mkdirSync(path.dirname(path.join(model, file)), { recursive: true }); fs.writeFileSync(path.join(model, file), '# Example\n'); }
  git(model, 'add', '-A');
  git(model, 'commit', '-q', '-m', 'start');
  git(model, 'checkout', '-q', '-b', BRANCH);
}

// `change` alters the profile on the target branch before the own branch starts. It can also write files into the folder, its second value.
function makeProject(folder, change) {
  if (!model) buildModel();
  copyTree(model, folder);
  if (change) {
    const p = sample(); change(p, folder);
    git(folder, 'checkout', '-q', 'main');
    fs.writeFileSync(path.join(folder, 'wizzed.json'), JSON.stringify(p, null, 2));
    git(folder, 'add', '-A');
    git(folder, 'commit', '-qm', 'profile');
    git(folder, 'checkout', '-q', '-B', BRANCH);
  }
  return folder;
}
module.exports = { makeProject, BRANCH };
