'use strict';
// Compares the documents of Wizzed with its code, with the same parts that wz uses for other projects (R1-33). It looks at the files as they
// are here, committed or not, changes none of them, and ends with 1 if something is missing. Every fault counts: none is "old" here.
const fs = require('fs'), os = require('os'), path = require('path');
const { execFileSync } = require('child_process');
const { git } = require('../core/git.js');
const { known, guard, addAll } = require('../core/git-settings.js');
const documents = require('../core/documents.js');
const examples = require('../core/examples.js');
const { controller } = require('../core/process-tree.js');
const { parse } = require('../core/profile.js');

const root = path.join(__dirname, '..');

// The present files as a tree of Git, through an index of its own, so that the real one stays as it is. Like wz it runs no program that a session wrote into the settings of Git.
async function present(folder, project) {
  const file = path.resolve(root, (await git(['rev-parse', '--git-path', 'index'], { cwd: root })).stdout), index = path.join(folder, 'index');
  if (fs.existsSync(file)) fs.copyFileSync(file, index); // So Git reads only what changed.
  const set = { 'core.safecrlf': 'false', ...await guard(root, await known(project)) };
  await addAll(root, { set, index });
  return (await git(['write-tree'], { cwd: root, index, set })).stdout;
}

async function main() {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'wz-documents-')), faults = [];
  const control = await controller();
  try {
    const profile = parse(fs.readFileSync(path.join(root, 'wizzed.json'), 'utf8')), tree = await present(folder, profile.project);
    const files = [...(await documents.tree(root, tree)).keys()], log = path.join(folder, 'log');
    for (const g of documents.missing(profile, files)) if (g.reason === null) faults.push(`${g.component}: no documentation of the kind ${g.kind}`);

    const { faults: dead, links } = await documents.deadLinks(root, tree, profile);
    faults.push(...dead.map(documents.line));

    const names = execFileSync(process.execPath, profile.entryPoints.slice(1), { cwd: root, encoding: 'utf8', windowsHide: true }).split('\n').filter(Boolean);
    faults.push(...(await documents.undocumented(root, tree, profile, names)).map(n => `not described: ${n}`));

    let tried = 0;
    for (const d of (await documents.examplesAt(root, tree, profile)).all) for (const e of d.examples) {
      const r = await examples.run(e, { root, env: process.env, control, log, seconds: 60 });
      tried++;
      if (r.fault || r.notRun) faults.push(`${d.file}:${e.line}: ${r.fault ?? r.notRun.message}`);
    }
    console.log(faults.length ? faults.join('\n') : `no errors: ${names.length} names, ${links} links, ${tried} ${tried === 1 ? 'example' : 'examples'}`);
  } finally { await control.close(); fs.rmSync(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 }); }
  if (faults.length) { console.log(`${faults.length} errors`); process.exitCode = 1; }
}
main();
