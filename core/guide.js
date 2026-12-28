'use strict';
// "wz --guide": the driving guide of this release (R3-58). The text lies in skills/wizzed/guide/, one file for each part; this file only prints it.
const fs = require('fs'), path = require('path');
const { EXIT, WzError } = require('./envelope.js');
const { home } = require('./config.js');
const { placeOf } = require('./session.js');
const { version } = require('../package.json');

const release = path.resolve(__dirname, '..'), slashes = p => p.replaceAll('\\', '/');
const PARTS = {
  start: 'Where do things stand, and what is the next step? What can this release not do?',
  drive: 'The way from the words of the owner to an accepted result, step by step',
  roles: 'Who does what: you, wz, the sessions that wz starts, the owner',
  find: 'Where each thing lies, and which command answers which question',
  create: 'How a new thing is made: profile, check, package, document and the others',
  design: 'The forms of a design: its lines and tables, the threat model, scored examples',
  trouble: 'What each exit code and each stop means, and what to do',
};

// The words that start this wz in a shell: the start file of the installation, or the source with its runtime. With "/" and quotation
// marks they mean the same in every shell; only PowerShell wants "& " before them.
const startFile = () => slashes(home('bin', process.platform === 'win32' ? 'wz.cmd' : 'wz'));
const words = () => release === path.resolve(home('app', version)) ? `"${startFile()}"` : `${path.parse(process.execPath).name} "${slashes(path.join(release, 'core', 'cli.js'))}"`;

// A session that wz started has one task and drives nothing (R3-57). wz keeps a folder for each of them, under a name that nobody else uses.
const startedByWz = id => /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id ?? '') && fs.existsSync(placeOf(id).folder);

const guideCommand = {
  usage: 'wz --guide [<part>]', words: [0, 1],
  summary: `The guide for an agent that drives Wizzed. Its parts: ${Object.keys(PARTS).join(', ')}. Without a part: start`,
  run({ words: [part = 'start'] }) {
    if (startedByWz(process.env.WZ_SESSION)) throw new WzError(EXIT.refused, 'STARTED_BY_WZ', 'wz started this session for one task, so it does not drive', 'Do only what your task says');
    if (!Object.hasOwn(PARTS, part)) throw new WzError(EXIT.wrongUse, 'WRONG_USE', `The guide has no part "${part}"`, `It has: ${Object.keys(PARTS).join(', ')}`);
    const parts = Object.entries(PARTS).map(([name, answers]) => ({ name, answers })), own = { version, wz: words(), release: slashes(release), parts };
    const text = fs.readFileSync(path.join(release, 'skills', 'wizzed', 'guide', `${part}.md`), 'utf8').replaceAll('\r\n', '\n').trimEnd();
    const head = [`Guide of Wizzed ${version}, part "${part}". In all parts:`, `  wz         stands for  ${own.wz}   (in PowerShell with "& " before it)`, `  <release>  stands for  ${own.release}`];
    if (part === 'start') head.push('The parts. Read only the one that you need:', ...parts.map(p => `  wz --guide ${p.name.padEnd(9)}${p.answers}`));
    return { data: { ...own, part, text }, text: `${head.join('\n')}\n\n${text}` };
  },
};

module.exports = { guideCommand, PARTS, words, startFile, startedByWz };
