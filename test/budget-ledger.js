'use strict';
// For the tests of the budget: readings as the maker of an agent gives them, and what wz wrote down on this device.
const fs = require('fs'), path = require('path');
const { tempFolder, environment } = require('./helpers.js');

const AGENT = { id: 'claude' }, PROJECT = 'example-tool';
const HOUR = 3_600_000, START = Date.now(), at = hours => new Date(START + hours * HOUR).toISOString();
// `hours`: when it was read, counted from the start of the test. `five`, `week`: percent, or [percent, hours until the reset].
function reading(five, week, hours = 0) {
  const one = (windowKey, given, reset) => { const [usedPercent, until] = [given, reset].flat().slice(0, 2); return { windowKey, usedPercent, resetsAt: until === null ? null : at(until) }; };
  return { schemaVersion: 1, status: 'ok', reason: null, windows: [one('five-hour', five, 5), one('weekly', week, 100)], session: null, source: 'claude', at: at(hours) };
}

// Gives this process a user profile of its own. Without another word the project of the tests is the core focus, so that it may start by itself.
function device(t, budget) {
  const home = tempFolder(t), own = environment(home), names = ['HOME', 'USERPROFILE'], before = names.map(n => process.env[n]);
  for (const n of names) process.env[n] = own[n] ?? home;
  t.after(() => names.forEach((n, i) => { if (before[i] === undefined) delete process.env[n]; else process.env[n] = before[i]; }));
  return ledgerOf(home, budget);
}
function ledgerOf(home, budget) {
  const file = path.join(home, '.wizzed', 'state', 'budget', 'claude.json'), settings = next => {
    fs.mkdirSync(path.join(home, '.wizzed'), { recursive: true });
    fs.writeFileSync(path.join(home, '.wizzed', 'config.json'), JSON.stringify({ schemaVersion: 1, device: 'here', projects: [], ...(next && { budget: { coreFocus: PROJECT, ...next } }) }));
  };
  settings(budget);
  const ledger = () => JSON.parse(fs.readFileSync(file, 'utf8'));
  return { file, settings, ledger, spent: () => Math.round(ledger().weeks.at(-1).spent * 10) / 10, change: work => { const l = ledger(); work(l); fs.writeFileSync(file, JSON.stringify(l)); } };
}

module.exports = { AGENT, PROJECT, HOUR, at, reading, device, ledgerOf };
