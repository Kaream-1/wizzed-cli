'use strict';
// What the session of test/fake-agent.js does in the tests of `wz run`. work.json beside the stand-in holds one entry per session, and the
// last one counts for all that follow: { files, own, message, keep, git, end }. `own` writes into the folder of the package; `keep` leaves the files uncommitted; `git` are commands of
// Git, and what became of them goes into said.json; `end` ends wz by force while the session
// still works.
const fs = require('fs'), path = require('path');
const { spawnSync } = require('child_process');

const git = (...words) => spawnSync('git', ['-c', 'user.name=session', '-c', 'user.email=session@example.invalid', '-c', 'maintenance.auto=false', ...words], { encoding: 'utf8' });

module.exports = async ({ folder, note }) => {
  const all = JSON.parse(fs.readFileSync(path.join(folder, 'work.json'), 'utf8')), number = fs.readdirSync(path.join(folder, 'seen')).filter(f => f.endsWith('session.json')).length;
  const { files = {}, own, message = 'Work', keep, git: commands = [], end } = all[Math.min(number, all.length) - 1];
  if (own) files[`${note.input.match(/^Build the work package (\S+)\.\s/)[1]}/a.txt`] = 'own\n';
  for (const [file, text] of Object.entries(files)) if (text === null) fs.rmSync(file); else { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); }
  if (!keep) { git('add', '-A'); if (git('diff', '--cached', '--quiet').status) git('commit', '-qm', message); }
  if (commands.length) fs.writeFileSync(path.join(folder, 'said.json'), JSON.stringify(commands.map(words => { const r = git(...words); return { words, exitCode: r.status, said: r.stderr }; })));
  if (end) { process.kill(+note.env.WZ_PROCESS, 'SIGKILL'); await new Promise(resolve => setTimeout(resolve, 20_000)); fs.writeFileSync('too-late.txt', ''); }
};
