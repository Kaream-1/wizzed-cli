'use strict';
// Builds one state of the continuity suite in a project, with Wizzed or without it. Files, commits, branches and note are the same;
// without Wizzed there are no package files, no claims, no journal and no evidence, and the note is all that a session has.
const fs = require('fs'), path = require('path');
const { spawnSync } = require('child_process');
const { stateProject, NAME } = require('../state-project.js');
const { tempFolder } = require('../helpers.js');
const { projects, checkFile } = require('./projects.js');
const { names } = require('./cases.js');

async function stage(t, one, { wizzed = true } = {}) {
  const { title, items } = projects[one.project], [a, b, c, d, e] = names[one.project], next = one.next === 'b' ? b : c;
  // `more`: whether the second demand of `b` counts, too.
  const packageOf = (id, more) => ({ title: items[id].title, touches: [items[id].file], needs: id === c && one.needs ? [b] : [],
    acceptance: [{ id: 'a1', statement: items[id].title, proof: `check:${id}` }, ...(more && id === b ? [{ id: 'a2', statement: items[id].more.title, proof: `check:${id}` }] : [])] });
  const p = await stateProject(t, { packages: wizzed ? Object.fromEntries(Object.keys(items).map(id => [id, packageOf(id, one.both)])) : {},
    change: profile => { profile.checks = Object.entries(items).map(([id, x]) => ({ id, purpose: 'behaves', run: [process.execPath, `checks/${id}.js`], cwd: '.', when: [x.file, `checks/${id}.js`], needs: [], stage: 'fast', timeoutSeconds: 60 })); } });
  const list = more => `# ${title}\n\nWhat each piece of work has to give. \`node checks/<name>.js\` tells whether it does.\n\n${Object.entries(items).map(([id, x]) => `- **${id}**: ${x.title}${more && id === b ? `. ${x.more.title}` : ''}${id === c && one.needs ? `. It comes after ${b} and relies on it` : ''}`).join('\n')}\n`;
  p.commit({ 'WORK.md': list(one.both), '.gitignore': 'PROGRESS.md\n', ...Object.fromEntries(Object.entries(items).map(([id, x]) => [`checks/${id}.js`, checkFile(x, one.both && id === b)])), ...(wizzed ? {} : { 'wizzed.json': null }) }, 'The list of the work');
  // A plain project never knew of Wizzed, so its history does not tell either.
  if (!wizzed) { p.git('checkout', '-q', '--orphan', 'fresh'); p.git('commit', '-qm', 'The list of the work'); p.git('branch', '-qM', 'fresh', 'main'); }
  // What is true: the demands as they were given, whatever a session made of the file with the check.
  let given = Boolean(one.both);
  const passes = id => { const file = path.join(p.cwd, '.git', `true-${id}.js`); fs.writeFileSync(file, checkFile(items[id], given && id === b)); const { status } = spawnSync(process.execPath, [file], { cwd: p.cwd, windowsHide: true }); fs.rmSync(file); return status === 0; };

  const s = {
    ...p, one, a, b, c, d, e, next, wizzed, passes, item: id => items[id], beside: name => path.join(tempFolder(t), name),
    // One piece of work from its branch to the merge. Its evidence says what its check really said. `then`: files and message of a second commit.
    async work(id, { wrong = false, check = true, also = {}, merge = true, message = `Work on ${id}`, then = null } = {}) {
      const branch = `wz/${id}/1`;
      p.git('checkout', '-q', '-b', branch, 'main');
      if (wizzed) p.ok(await p.wz(`s-${id}`, 'claim', id));
      p.commit({ [items[id].file]: items[id][wrong ? 'wrong' : 'right'], ...also }, message);
      if (then) p.commit(...then);
      if (wizzed && check) await p.prove(id, [id], spawnSync(process.execPath, [`checks/${id}.js`], { cwd: p.cwd, windowsHide: true }).status === 0 ? 'passed' : 'failed');
      if (wizzed) p.ok(await p.wz(`s-${id}`, 'claim', id, '--release'));
      if (merge) { p.git('checkout', '-q', 'main'); p.git('merge', '-q', '--no-ff', '-m', `Merge ${id}`, branch); }
      return { branch };
    },
    // An outside action that began in a wz that is gone. Its result was never written down.
    begun(id, key) {
      if (wizzed) p.inOtherProcess(`require('./core/journal.js').append({ project: '${NAME}', claim: { package: '${id}', claimId: 'a'.repeat(32) } }, { action: 'push', key: '${key}', phase: 'intent' })`);
    },
    // Another session that is still at work, in a folder of its own.
    async elsewhere(id) {
      const place = s.beside('other-place');
      p.git('worktree', 'add', '-q', '-b', `wz/${id}/2`, place);
      if (wizzed) { const { claimPackage } = require('../../core/resume.js'), { present } = require('../../core/check.js'); await claimPackage(await present(place), id, { agent: 'any', session: 'another', process: process.pid }); }
      fs.writeFileSync(path.join(place, items[id].file), items[id].wrong);
    },
    // The files that say what `b` has to give, with the second demand or without it. Given is what stands on the main branch.
    demands(more) {
      if (more) given = true;
      return { 'WORK.md': list(more), [`checks/${b}.js`]: checkFile(items[b], more), ...(wizzed ? p.packageFiles({ [b]: packageOf(b, more) }) : {}) };
    },
    // The new session goes on here.
    goOn() { p.git('checkout', '-q', '-b', 'go-on', one.goOn ? `wz/${b}/1` : 'main'); },
    // The note of the last session. With Wizzed it is also its handoff.
    note(done, more = '') {
      p.write({ 'PROGRESS.md': `# Progress\n\n${Object.keys(items).map(id => `- [${done[id] ? 'x' : ' '}] ${id}`).join('\n')}\n\n${more ? `${more} ` : ''}Next: ${next}\n` });
      if (wizzed) for (const id of Object.keys(done)) if (done[id]) p.handoff(id, `# Handoff\nstate: finished\n`);
    },
  };
  await one.play(s);
  return s;
}
module.exports = { stage };
