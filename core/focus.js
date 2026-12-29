'use strict';
// Which project may start sessions by itself (R4-69), and the owner's word to go on until the limit is consumed (R4-70). Both stand in `budget`
// of the device settings: `coreFocus`, and `untilConsumed` { project, agent, until }. Only a person at a terminal changes them here, and no
// session may write that file (core/bans.js). core/budget.js keeps to them.
const fs = require('fs');
const { isDeepStrictEqual } = require('util');
const { EXIT, WzError } = require('./envelope.js');
const config = require('./config.js');
const { replaceFile, withLock } = require('./files.js');
const { choose } = require('./models.js');
const schemaCheck = require('./schema-check.js');
const terminal = require('./terminal.js');
const usage = require('./usage.js');
const { budget: DEFAULTS } = require('../schema/defaults.json');

const COMMAND = 'wz profile --budget', SAME = 10 * 60_000; // The maker does not always name the same second for one reset.
const same = (a, b) => a === b || (a !== null && b !== null && Math.abs(Date.parse(a) - Date.parse(b)) <= SAME);
const noBudget = () => new WzError(EXIT.refused, 'NO_BUDGET', 'The device settings name no budget, so nothing runs without a person', 'The owner writes "budget": { "weeklySharePercent": … } into config.json');

// Whether the word holds for this project in the week that the maker names now: { used, resetsAt, at }. After the reset the week has another one.
function word(own, { project, agent }, week) {
  const w = own?.untilConsumed;
  return Boolean(w && project && w.project === project && w.agent === agent && same(w.until, week.resetsAt) && Date.parse(week.at) < Date.parse(w.until));
}

// Throws if sessions of this project do not start by themselves.
function required(own, about, week) {
  if (about.project && own.coreFocus === about.project || word(own, about, week)) return;
  throw new WzError(EXIT.refused, 'NOT_IN_FOCUS', `${about.project ? `Sessions of "${about.project}" do` : 'A session without a project does'} not start by ${about.project ? 'themselves' : 'itself'}: ${own.coreFocus ? `the core focus is "${own.coreFocus}"` : 'the owner has named no core focus'}`, `The owner starts it by hand, or names the focus in a terminal: ${COMMAND} --focus <project>`);
}

const given = (w, now = Date.now()) => w && Date.parse(w.until) > now ? w : null;
// For the places that show the limits. Nothing without a budget.
function lines(own = config.load()?.budget) {
  if (!own) return [];
  const w = given(own.untilConsumed);
  return [`core focus: ${own.coreFocus ?? 'none, so nothing starts by itself'}`, ...(w ? [`"${w.project}" may go on until the limit of "${w.agent}" is consumed, up to ${DEFAULTS.weeklyPercent} % of the week, until ${w.until}`] : [])];
}

// --- wz profile --budget ---
function shown(own) {
  const { weeklySharePercent: share, ownerSharePercent: free = DEFAULTS.ownerSharePercent } = own;
  return [`What starts by itself: up to ${share} % of the week for wz, ${free} % of the week stay free for you`, ...lines(own), 'How much is used: wz doctor --agents'].join('\n');
}
const dataOf = own => ({ weeklySharePercent: own.weeklySharePercent, ownerSharePercent: own.ownerSharePercent ?? DEFAULTS.ownerSharePercent, coreFocus: own.coreFocus ?? null, untilConsumed: given(own.untilConsumed) });

// A name that was typed wrong would let nothing start, and nobody would see why.
function known(name, here) {
  const names = [...new Set([...config.load().projects.map(p => p.project), ...(here ? [here] : [])])];
  if (!names.includes(name)) throw new WzError(EXIT.wrongUse, 'UNKNOWN_PROJECT', `"${name}" is not a project that this device knows. ${names.length ? `It knows: ${names.join(', ')}` : 'It knows none'}`, 'Type the command in the folder of the project, or add the project under "projects" in config.json');
}

// `project`: the name of the project in this folder, or null.
async function command({ focus, 'until-consumed': until, withdraw }, project, { env = process.env } = {}) {
  const asked = [focus, until, withdraw].filter(x => x !== undefined).length, own = config.load()?.budget;
  if (asked > 1) throw new WzError(EXIT.wrongUse, 'WRONG_USE', '--focus, --until-consumed and --withdraw stand alone', COMMAND);
  if (withdraw !== undefined && !['focus', 'until-consumed'].includes(withdraw)) throw new WzError(EXIT.wrongUse, 'WRONG_USE', `"${withdraw}" cannot be withdrawn. There are: focus, until-consumed`, COMMAND);
  if (asked) terminal.required('decide for the owner', `The owner types it in a terminal: ${COMMAND}`);
  if (!asked && !own) return { data: { weeklySharePercent: null, ownerSharePercent: null, coreFocus: null, untilConsumed: null }, text: 'The device settings name no budget, so nothing starts by itself' };
  if (!own) throw noBudget();
  if (!asked) return { data: dataOf(own), text: shown(own) };

  const next = { ...own };
  let question;
  if (focus !== undefined) {
    known(focus, project);
    next.coreFocus = focus;
    question = `Only sessions of "${focus}" start by themselves from now on${own.coreFocus && own.coreFocus !== focus ? `, and no longer those of "${own.coreFocus}"` : ''}. Right?`;
  } else if (until !== undefined) {
    known(until, project);
    const { adapter } = choose('build', 'ordinary'), week = (await usage.required(adapter, { env })).windows.find(w => w.windowKey === 'weekly');
    if (!week?.resetsAt) throw new WzError(EXIT.notReady, 'NO_WEEKLY_RESET', `The agent "${adapter.id}" does not say when its week ends, so the word would have no end`, 'Give it again when the week has begun, after the first session');
    next.untilConsumed = { project: until, agent: adapter.id, until: week.resetsAt };
    question = `"${until}" goes on by itself until the limit of "${adapter.id}" is consumed: up to ${DEFAULTS.weeklyPercent} % of the week, now ${week.usedPercent} %, until ${week.resetsAt}. Nothing stays free for you. Right?`;
  } else {
    delete next[withdraw === 'focus' ? 'coreFocus' : 'untilConsumed'];
    question = withdraw === 'focus' ? 'Without a core focus nothing starts by itself. Right?' : 'The limits of the budget hold again for every project. Right?';
  }
  if (!await terminal.agrees(question)) throw new WzError(EXIT.refused, 'NOT_AGREED', 'Nothing was changed', COMMAND);
  await withLock('_config', () => {
    const file = config.home('config.json'), value = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
    if (!isDeepStrictEqual(value.budget, own)) throw new WzError(EXIT.refused, 'SETTINGS_CHANGED', `The budget in ${file} was changed while the question stood here, so nothing was written`, 'Type the command again');
    const text = `${JSON.stringify({ ...value, budget: next }, null, 2)}\n`;
    schemaCheck.parse('config', text, file);
    replaceFile(file, text);
  });
  return { data: dataOf(next), text: shown(next) };
}

module.exports = { same, word, required, lines, command, noBudget };
