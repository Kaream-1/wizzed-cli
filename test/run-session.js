'use strict';
// What the session of test/fake-agent.js does in the tests of `wz run`. work.json beside the stand-in holds one entry per session, and the
// last one counts for all that follow: { files, own, message, keep, git, say, until, stay, end }. `own` writes into the folder of the package; `keep` leaves the files uncommitted; `git` are commands of
// Git, and what became of them goes into said.json; `say` is what it reports then: events, a number for so many
// milliseconds of rest, or { files } to write in between; `until: 'saved'` waits for a checkpoint; `stay` never ends by itself; `end` ends wz by force while the session still works.
const fs = require('fs'), path = require('path');
const { spawnSync } = require('child_process');

const git = (...words) => spawnSync('git', ['-c', 'user.name=session', '-c', 'user.email=session@example.invalid', '-c', 'maintenance.auto=false', ...words], { encoding: 'utf8' });
const rest = ms => new Promise(resolve => setTimeout(resolve, ms));

module.exports = async ({ folder, note }) => {
  const all = JSON.parse(fs.readFileSync(path.join(folder, 'work.json'), 'utf8')), number = fs.readdirSync(path.join(folder, 'seen')).filter(f => f.endsWith('session.json')).length;
  const { files = {}, own, message = 'Work', keep, git: commands = [], say = [], until, stay, end } = all[Math.min(number, all.length) - 1];
  if (own) files[`${note.input.match(/^Build the work package (\S+)\.\s/)[1]}/a.txt`] = 'own\n';
  const write = list => { for (const [file, text] of Object.entries(list)) if (text === null) fs.rmSync(file); else { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); } };
  write(files);
  if (!keep) { git('add', '-A'); if (git('diff', '--cached', '--quiet').status) git('commit', '-qm', message); }
  if (commands.length) fs.writeFileSync(path.join(folder, 'said.json'), JSON.stringify(commands.map(words => { const r = git(...words); return { words, exitCode: r.status, said: r.stderr }; })));
  for (const one of say) if (typeof one === 'number') await rest(one); else if (one.files) write(one.files); else fs.writeSync(1, `${JSON.stringify(one)}\n`);
  for (const last = Date.now() + 60_000; until === 'saved' && Date.now() < last && !git('for-each-ref', 'refs/wizzed/').stdout;) await rest(200);
  if (stay) await new Promise(() => setInterval(() => {}, 1000));
  if (end) { process.kill(+note.env.WZ_PROCESS, 'SIGKILL'); await rest(20_000); fs.writeFileSync('too-late.txt', ''); }
};
