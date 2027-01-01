'use strict';
// The checks of the SEO pack. usage: check.js found | hidden, in the folder of the component, or: check.js ready <component>
const settings = require('./settings.js');
const { traitsOf } = require('../security/level.js');
const { allow, report, speak } = require('../common/settings.js');

const FEW = 5;
const CHECKS = { found: (folder, s) => require('./found.js').found(folder, s), hidden: (folder, s) => require('./hidden.js').hidden(folder, s) };

// One line for each text, with the addresses for which it counts.
function grouped(lines) {
  const by = new Map();
  for (const line of new Set(lines)) { const [, at, text] = /^((?:the test copy: )?\S+): ([\s\S]*)$/.exec(line) ?? [null, '', line]; by.set(text, [...by.get(text) ?? [], at]); }
  const copy = 'the test copy: ', places = at => at.every(a => a.startsWith(copy)) ? copy + at.slice(0, FEW).map(a => a.slice(copy.length)).join(' ') : at.slice(0, FEW).join(' ');
  return [...by].map(([text, at]) => at.some(Boolean) ? `${places(at)}${at.length > FEW ? ` and ${at.length - FEW} more` : ''}: ${text}` : text);
}

// Without a readable file the answer is "yes": then the check itself runs and names the fault.
function ready(folder) {
  const { settings: found, faults } = settings.read(folder);
  return faults.length || found.site ? 'a site that can be started' : `${settings.FILE} does not say how the site starts`;
}

async function main([name, component = '.']) {
  if (name === 'ready') return { text: ready(component), code: 0 };
  if (!Object.hasOwn(CHECKS, name)) return { text: `usage: check.js ${Object.keys(CHECKS).join(' | ')} | ready <component>`, code: 2 };
  const { settings: found, faults } = settings.read(process.cwd(), traitsOf(process.cwd()));
  if (faults.length) return report({ faults, notes: [] });
  const r = await CHECKS[name](process.cwd(), found), lines = list => list.map(([at, text]) => `${at}: ${text}`), left = allow({ faults: lines(r.faults), notes: lines(r.notes) }, found.exceptions, name);
  return report({ faults: grouped(left.faults), notes: grouped(left.notes), last: r.last });
}

module.exports = { ready, grouped };
if (require.main === module) speak(main);
