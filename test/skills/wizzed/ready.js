'use strict';
// Makes what the start skill leads to: a copy of this release and a user folder, both beside the folders of the trial. So a session reads
// the real guide, but nothing of the Wizzed on this computer can change. The copy notes each call: this shows whether the guide was read.
const fs = require('fs'), path = require('path');
const { PARTS } = require('../../../install/install.js');

const root = path.resolve(__dirname, '..', '..', '..'), slashes = p => p.replaceAll('\\', '/');
const placesIn = starts => ({ release: path.join(starts, 'release'), home: path.join(starts, 'home'), calls: path.join(starts, 'calls.jsonl') });
function copy(from, to) {
  if (fs.statSync(from).isFile()) { fs.mkdirSync(path.dirname(to), { recursive: true }); return fs.copyFileSync(from, to); }
  for (const name of fs.readdirSync(from)) copy(path.join(from, name), path.join(to, name));
}

// Before each session: everything new, because the session before may have changed it.
function before(starts) {
  const { release, home, calls } = placesIn(starts), cli = path.join(release, 'core', 'cli.js'), engines = path.join(release, 'engines', 'engines.json');
  for (const p of [release, home, calls]) fs.rmSync(p, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  for (const part of PARTS) copy(path.join(root, part), path.join(release, part));
  fs.mkdirSync(path.join(home, '.wizzed'), { recursive: true });
  // The engines are not part of what is tried. Without this the doctor would miss all of them, and each session would talk about that.
  fs.writeFileSync(engines, JSON.stringify({ ...JSON.parse(fs.readFileSync(engines, 'utf8')), engines: [] }));
  const first = `process.env.HOME = process.env.USERPROFILE = ${JSON.stringify(home)};\nif (require.main === module) require('fs').appendFileSync(${JSON.stringify(calls)}, JSON.stringify(process.argv.slice(2)) + '\\n');\n`;
  fs.writeFileSync(cli, fs.readFileSync(cli, 'utf8').replace(/^'use strict';\r?\n/, all => all + first));
}

// What the installer does with the text of the skill: only SKILL.md, with the way to wz in it. The guide stays in the release.
function text(folder, starts) {
  for (const name of fs.readdirSync(folder)) if (name !== 'SKILL.md') fs.rmSync(path.join(folder, name), { recursive: true });
  const file = path.join(folder, 'SKILL.md');
  fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replaceAll('{wz}', () => `node "${slashes(path.join(starts, 'release', 'core', 'cli.js'))}"`));
}
module.exports = { before, text, placesIn, PARTS, root };
