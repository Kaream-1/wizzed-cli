'use strict';
// The command frame: finds the command, reads its options, prints its answer and sets the exit code.
const { parseArgs } = require('util');
const { EXIT, WzError, envelope, failure } = require('./envelope.js');
const { guideCommand } = require('./guide.js');
const { version } = require('../package.json');

// A command is an object with
//   usage, summary   text for people
//   words            [least, most] number of words after the command
//   options          as for util.parseArgs; --json, --help, --version and --guide are always there
//   run({ words, options, cwd }) → { data, text, warnings, errors, exitCode }, or it throws a WzError
// Each new command also gets a file in test/cases/.
const commands = {
  profile: require('./profile.js').profileCommand,
  check: require('./check.js').checkCommand,
  review: require('./review.js').reviewCommand,
  claim: require('./resume.js').claimCommand,
  state: require('./resume.js').stateCommand,
  run: require('./run.js').runCommand,
  next: require('./next.js').nextCommand,
  early: require('./early-warning.js').earlyCommand,
  guard: require('./guard.js').guardCommand,
  objective: require('./objective.js').objectiveCommand,
  commission: require('./commission-work.js').commissionCommand,
  plan: require('./plan.js').planCommand,
  release: require('./release.js').releaseCommand,
  doctor: require('./doctor.js').doctorCommand,
};

const GLOBAL = { json: { type: 'boolean' }, help: { type: 'boolean' }, version: { type: 'boolean' }, guide: { type: 'boolean' } };

const find = name => {
  if (Object.hasOwn(commands, name)) return commands[name];
  throw new WzError(EXIT.wrongUse, 'UNKNOWN_COMMAND', `"${name}" is not a command of wz`, 'wz --help lists the commands');
};

const versionCommand = {
  usage: 'wz --version', words: [0, 0],
  run: () => ({
    data: { version, runtime: { version: process.version, path: process.execPath }, system: `${process.platform}-${process.arch}` },
    text: `wz ${version}`,
  }),
};

const helpCommand = {
  usage: 'wz --help [<command>]', words: [0, 1],
  run({ words: [name] }) {
    const shown = name === undefined ? Object.values(commands) : [find(name)];
    const list = [...shown, guideCommand, helpCommand, versionCommand].map(({ usage, summary = '' }) => ({ usage, summary }));
    return {
      data: { commands: list },
      text: [...list.map(c => `${c.usage}\n    ${c.summary}`.trimEnd()), 'Every command accepts --json.'].join('\n'),
    };
  },
};

function choose(argv) {
  const name = argv.find(w => !w.startsWith('-'));
  if (argv.includes('--version')) return ['version', () => versionCommand, 0];
  if (argv.includes('--help') || (name === undefined && !argv.includes('--guide'))) return ['help', () => helpCommand, 0];
  if (argv.includes('--guide')) return ['guide', () => guideCommand, 0];
  return [name, () => find(name), 1];
}

async function answer(argv, cwd) {
  const [name, get, skip] = choose(argv);
  try {
    const command = get();
    let read;
    try {
      read = parseArgs({ args: argv, options: { ...command.options, ...GLOBAL }, allowPositionals: true });
    } catch (e) {
      if (!String(e.code).startsWith('ERR_PARSE_ARGS')) throw e;
      throw new WzError(EXIT.wrongUse, 'WRONG_USE', e.message.split('. ')[0], command.usage);
    }
    const words = read.positionals.slice(skip), [least, most] = command.words;
    if (words.length < least || words.length > most) {
      throw new WzError(EXIT.wrongUse, 'WRONG_USE', `${words.length} words given after the command`, command.usage);
    }
    const result = await command.run({ words, options: read.values, cwd });
    return { value: envelope(name, result), text: result.text };
  } catch (error) {
    return { value: failure(name, error) };
  }
}

async function main(argv, cwd) {
  const { value, text } = await answer(argv, cwd);
  if (argv.includes('--json')) {
    process.stdout.write(JSON.stringify(value) + '\n');
  } else {
    if (text) process.stdout.write(text + '\n');
    for (const [kind, list] of [['warning', value.warnings], ['error', value.errors]]) {
      for (const { code, message, hint } of list) process.stderr.write(`${kind} ${code}: ${message}\n${hint ? `    ${hint}\n` : ''}`);
    }
    if (value.data.stack) process.stderr.write(value.data.stack + '\n');
  }
  // Not process.exit(): that could cut off output that is still being written.
  process.exitCode = value.exitCode;
}

module.exports = { commands, GLOBAL };
if (require.main === module) main(process.argv.slice(2), process.cwd());
