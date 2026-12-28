'use strict';
// What the session of test/fake-agent.js does in the tests of `wz run`. work.json beside the stand-in holds one entry per session, and the
// last one counts for all that follow: { files, own, message, keep, git, say, until, stay, halt, child, crash, end }. `own` writes into the folder of the package; `keep` leaves the files uncommitted; `git` are commands of
// Git, and what became of them goes into said.json; `say` is what it reports then: events, a number for so many
// milliseconds of rest, or { files } to write in between; `until: 'saved'` waits for a checkpoint, `until: 'told'` for a message of the owner, without reading it, and `until: 'sent'` until the test writes the file sent beside the stand-in; `stay` never ends by itself; `halt` asks the run to stop and stays; `child` leaves a program behind, whose number goes into the file child; `crash` ends without a result; `hear` waits for a word of the owner and writes it into the file that it names; `end` ends wz by force while the session still works.
const fs = require('fs'), path = require('path');
const { spawn, spawnSync } = require('child_process');

const git = (...words) => spawnSync('git', ['-c', 'user.name=session', '-c', 'user.email=session@example.invalid', '-c', 'maintenance.auto=false', ...words], { encoding: 'utf8' });
const rest = ms => new Promise(resolve => setTimeout(resolve, ms));

module.exports = async ({ folder, note, hear }) => {
  const all = JSON.parse(fs.readFileSync(path.join(folder, 'work.json'), 'utf8')), number = fs.readdirSync(path.join(folder, 'seen')).filter(f => f.endsWith('session.json')).length;
  const { files = {}, own, message = 'Work', keep, git: commands = [], say = [], until, stay, halt, child, crash, end, hear: into } = all[Math.min(number, all.length) - 1];
  if (own) files[`${note.input.match(/^Build the work package (\S+)\.\s/m)[1]}/a.txt`] = 'own\n';
  if (into) files[into] = `${hear()}\n`;
  const write = list => { for (const [file, text] of Object.entries(list)) if (text === null) fs.rmSync(file); else { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); } };
  write(files);
  if (!keep) { git('add', '-A'); if (git('diff', '--cached', '--quiet').status) git('commit', '-qm', message); }
  if (commands.length) fs.writeFileSync(path.join(folder, 'said.json'), JSON.stringify(commands.map(words => { const r = git(...words); return { words, exitCode: r.status, said: r.stderr }; })));
  for (const one of say) if (typeof one === 'number') await rest(one); else if (one.files) write(one.files); else fs.writeSync(1, `${JSON.stringify(one)}\n`);
  for (const last = Date.now() + 60_000; until === 'saved' && Date.now() < last && !git('for-each-ref', 'refs/wizzed/').stdout;) await rest(200);
  if (until === 'told') { await told(note.env); await rest(1500); }
  for (const last = Date.now() + 90_000; until === 'sent' && Date.now() < last && !fs.existsSync(path.join(folder, 'sent'));) await rest(200);
  // The owner asks the run to stop while this session works.
  if (halt) module.exports.halt(note);
  if (child) spawn(process.execPath, ['-e', `require('fs').writeFileSync(${JSON.stringify(path.join(folder, 'child'))}, String(process.pid)); setInterval(() => {}, 1000)`], { detached: true, stdio: 'ignore', windowsHide: true }).unref();
  if (crash) process.exit(1);
  if (stay || halt) await new Promise(() => setInterval(() => {}, 1000));
  if (end) { process.kill(+note.env.WZ_PROCESS, 'SIGKILL'); await rest(20_000); fs.writeFileSync('too-late.txt', ''); }
};
// Waits until the owner has written a message.
const told = module.exports.told = async env => { for (const last = Date.now() + 60_000, at = path.join(env.USERPROFILE ?? env.HOME, '.wizzed', 'state', 'messages'); Date.now() < last && !(fs.existsSync(at) && fs.readdirSync(at, { recursive: true }).some(f => f.endsWith('.json')));) await rest(200); };
// As "wz run --stop" does it: the request means the run that started this session.
module.exports.halt = note => {
  const to = path.join(note.env.USERPROFILE ?? note.env.HOME, '.wizzed', 'state', 'stop');
  fs.mkdirSync(to, { recursive: true }); fs.writeFileSync(path.join(to, 'example-tool'), JSON.stringify({ process: +note.env.WZ_PROCESS, at: new Date().toISOString() }));
};
