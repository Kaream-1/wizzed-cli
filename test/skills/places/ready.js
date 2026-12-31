'use strict';
// Both sides of this comparison have the skill `build` and the type check of the project; only one side also has `--where` and `--errors` (R4-66).
// So the text "without" of the frame is here the plain skill, which lies in the project from the start, and the other text takes its place.
//   given(draft, place, starts)   lays the plain skill and the type check into the project, for both sides
//   text(folder, starts)          writes the way to wz into the text that has the two sentences
// The engine comes from the folder that WZ_TEST_ENGINES names (node test/real-engines.js <folder>). Its program is also the type check.
// Each run of the type check and of wz leaves a line in .git, which no session looks at and Git does not count: report.js reads them.
const fs = require('fs'), path = require('path');
const wizzed = require('../wizzed/ready.js');
const { real } = require('../../real-engines.js');
const engines = require('../../../core/engines.js');

const PLAIN = path.join(__dirname, 'texts', 'plain', 'SKILL.md'), LAUNCHER = 'node_modules/typescript/bin/tsc';
const note = file => `require('fs').appendFileSync('.git/${file}', JSON.stringify(entry) + '\\n')`;
const made = new Map();

// The release with this one engine, once for each trial.
function setUp(starts) {
  if (made.has(starts)) return made.get(starts);
  if (real.skip) throw new Error('This comparison needs the real engine: set WZ_TEST_ENGINES');
  const { release, home } = wizzed.placesIn(starts), engine = engines.list().engines.find(e => e.id === 'places'), list = path.join(release, 'engines', 'engines.json'), cli = path.join(release, 'core', 'cli.js');
  wizzed.before(starts);
  fs.writeFileSync(list, JSON.stringify({ ...JSON.parse(fs.readFileSync(list, 'utf8')), engines: [engine] }));
  fs.writeFileSync(cli, fs.readFileSync(cli, 'utf8').replace(/^'use strict';\r?\n/, all => `${all}if (require.main === module && require('fs').existsSync('.git')) process.on('exit', code => { const entry = { words: process.argv.slice(2), code }; ${note('wz.jsonl')}; });\n`));
  real.install(home, 'places');
  const program = path.join(home, '.wizzed', 'engines', 'places', engine.version, 'package', 'lib', process.platform === 'win32' ? 'tsc.exe' : 'tsc');
  made.set(starts, program);
  return program;
}

function given(draft, place, starts) {
  const program = setUp(starts), launcher = path.join(draft, LAUNCHER), skill = path.join(draft, place('build'));
  fs.mkdirSync(path.dirname(launcher), { recursive: true });
  fs.writeFileSync(path.join(draft, 'node_modules', 'typescript', 'package.json'), `${JSON.stringify({ name: 'typescript', version: '7.1.2', type: 'commonjs', bin: { tsc: 'bin/tsc' } }, null, 2)}\n`);
  fs.writeFileSync(launcher, `#!/usr/bin/env node\nconst r = require('child_process').spawnSync(${JSON.stringify(program)}, process.argv.slice(2), { stdio: 'inherit', windowsHide: true }), entry = { code: r.status };\nif (require('fs').existsSync('.git') && !process.env.RIGHT_ANSWERS) ${note('types.jsonl')};\nprocess.exitCode = r.status ?? 1;\n`);
  fs.mkdirSync(skill, { recursive: true });
  fs.copyFileSync(PLAIN, path.join(skill, 'SKILL.md'));
}

const text = (folder, starts) => wizzed.text(folder, starts);
module.exports = { given, text, before() {}, LAUNCHER };
