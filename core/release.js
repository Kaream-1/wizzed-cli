'use strict';
// `wz release` (Spec 08, section 4). So far it holds only the delivery exam; building, publishing and going back come with WP8.02 to WP8.04.
const { EXIT, WzError } = require('./envelope.js');
const exam = require('./exam.js');

const STEPS = ['prepare', 'start', 'run', 'measured', 'judge', 'second-maker'], BELONGS = { commit: 'run', address: 'run', accepts: 'judge', reason: 'judge' };
const USAGE = 'wz release --exam [<name>] [--prepare <file> | --start | --run --commit <commit> [--address <address>] | --measured <file> | --judge <name> [--accepts yes | no --reason <text>] | --second-maker]';
const wrong = message => new WzError(EXIT.wrongUse, 'WRONG_USE', message, USAGE);

const releaseCommand = {
  usage: USAGE,
  summary: 'The delivery exam of a whole product. --prepare lets a session that builds nothing write hidden tests from the brief; --start fixes the marks before the build; --run looks for a leak, then runs the hidden tests on the delivered commit; --measured records what wz cannot see itself; --judge shows a person from outside what to judge and records their word; --second-maker asks an agent of another maker, if the owner allows that. Without one of them it shows how the exams stand',
  words: [0, 1],
  options: { exam: { type: 'boolean' }, prepare: { type: 'string' }, start: { type: 'boolean' }, run: { type: 'boolean' }, commit: { type: 'string' }, address: { type: 'string' }, measured: { type: 'string' }, judge: { type: 'string' }, accepts: { type: 'string' }, reason: { type: 'string' }, 'second-maker': { type: 'boolean' } },
  async run({ words: [id], options, cwd }) {
    if (!options.exam) throw wrong('So far wz release knows only --exam');
    const asked = STEPS.filter(s => options[s] !== undefined), [step] = asked;
    if (asked.length > 1) throw wrong(`${asked.map(s => `--${s}`).join(' and ')} do not go together`);
    for (const [o, s] of Object.entries(BELONGS)) if (options[o] !== undefined && step !== s) throw wrong(`--${o} belongs to --${s}`);
    if (step && !id) throw wrong(`--${step} needs the name of the exam`);
    if (id && !/^(?!.*\.\.)(?!.*\.lock$)[a-z0-9]([a-z0-9.-]{0,62}[a-z0-9])?$/.test(id)) throw wrong(`"${id}" is no name: small letters, digits, "-" and "."`);
    if (step === 'judge' && !options.judge.trim()) throw wrong('--judge needs a name');
    if (step === 'run' && !options.commit) throw wrong('--run needs --commit: the product as it was delivered');
    if (step) exam.fromOutside();
    if (step === 'prepare') return exam.prepare(id, options.prepare, cwd);
    const at = await exam.here(cwd);
    if (!step) return exam.status(id, at);
    if (step === 'start') return exam.begin(id, at);
    if (step === 'run') return exam.examine(id, options, at);
    if (step === 'measured') return exam.measured(id, options.measured, cwd, at);
    return step === 'judge' ? exam.judgedByPerson(id, options.judge, options, at) : exam.judgedByAgent(id, at);
  },
};

module.exports = { releaseCommand };
