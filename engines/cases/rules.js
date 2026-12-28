'use strict';
// Planted cases for the engine that keeps a decision by a rule (R3-31): "the page never reads the database directly". The answer: each
// break that was found, with the message that names the right way, and what the engine left alone rightly.
const fs = require('fs'), path = require('path');

const RIGHT_WAY = 'Ask src/server/api instead.';
const rule = (language, kinds) => `id: page-without-database-${language.toLowerCase()}\nlanguage: ${language}\nseverity: error\nmessage: The page never reads the database directly. ${RIGHT_WAY}\nfiles: ["src/page/**"]\nrule:\n  any:\n${kinds.map(k => `    - ${k}\n`).join('')}  has: { regex: database, stopBy: end }\n`;
const RULES = { 'rules/js.yml': rule('JavaScript', ['pattern: require($A)', 'kind: import_statement']), 'rules/ts.yml': rule('TypeScript', ['kind: import_statement']), 'rules/py.yml': rule('Python', ['kind: import_from_statement', 'kind: import_statement']) };
const BREAKS = { 'a module that is asked for': ['src/page/a.js', "const db = require('../server/database');\n"], 'a module that is imported': ['src/page/b.mjs', "import { read } from '../server/database.js';\n"],
  'a second language': ['src/page/c.ts', "import type { Row } from '../server/database';\n"], 'a third language': ['src/page/d.py', 'from server.database import read\n'] };
const FINE = { 'src/page/right.js': "const api = require('../server/api');\n", 'src/page/comment.js': "// const db = require('../server/database');\n", 'src/page/text.js': "const t = \"require('../server/database')\";\n", 'src/server/api.js': "const db = require('./database');\n" };

const write = (folder, files) => { for (const [name, text] of Object.entries(files)) { fs.mkdirSync(path.dirname(path.join(folder, name)), { recursive: true }); fs.writeFileSync(path.join(folder, name), text); } };
function look(run, folder, more = {}) {
  write(folder, { ...RULES, 'sgconfig.yml': 'ruleDirs: [rules]\n', ...more });
  return JSON.parse(run(['scan', '--json=compact'], { cwd: folder, accept: [0, 1] }));
}

function find(run, folder) {
  const bad = path.join(folder, 'bad'), good = path.join(folder, 'good'), foreign = path.join(folder, 'foreign'), of = Object.fromEntries(Object.values(BREAKS));
  const hits = look(run, bad, { ...of, ...FINE }), quiet = look(run, good, FINE), at = f => f.file.replaceAll('\\', '/');
  const found = Object.entries(BREAKS).filter(([, [file]]) => hits.some(h => at(h) === file && h.message.includes(RIGHT_WAY))).map(([name]) => name);
  if (!quiet.length && !hits.some(h => at(h) in FINE)) found.push('right code, a comment and a text with the same words are left alone');
  // The settings file of a project may name program code to load. It is not loaded, and the rules still work.
  const other = look(run, foreign, { ...of, 'sgconfig.yml': 'ruleDirs: [rules]\ncustomLanguages:\n  other:\n    libraryPath: ./other.bin\n    extensions: [other]\n', 'other.bin': 'not a library', 'a.other': 'x\n' });
  if (other.length === hits.length) found.push('program code that the settings file of a project names is not loaded');
  return found;
}

module.exports = { RIGHT_WAY, RULES, BREAKS, FINE, write, find };
