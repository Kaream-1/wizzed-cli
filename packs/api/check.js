'use strict';
// The checks of the API pack. usage: check.js description | service, in the folder of the component, or: check.js class | ready <component>
// `class` answers the rule that raises the class: 0 is no, 1 is yes with the reason.
const settings = require('./settings.js');
const { allow, report, speak } = require('../common/settings.js');

const CHECKS = {
  async description() {
    const { compare, line } = require('./compare.js'), { breaks, notes } = await compare(process.cwd());
    return { faults: breaks.map(line), notes, last: null };
  },
  service: (folder, found) => require('./service.js').tried(folder, found),
};

// Without a readable file the answer is "yes": then the check itself runs and names the fault.
function ready(folder) {
  const { settings: found, faults } = settings.read(folder);
  return faults.length || found.service ? 'a service that can be started' : `${settings.FILE} does not say how the service starts`;
}

async function main([name, component = '.']) {
  if (name === 'ready') return { text: ready(component), code: 0 };
  if (name === 'class') {
    const { compare, reason } = require('./compare.js'), says = reason((await compare(component)).breaks);
    return { text: says ?? 'nothing breaks a user', code: says ? 1 : 0 };
  }
  if (!Object.hasOwn(CHECKS, name)) return { text: `usage: check.js ${Object.keys(CHECKS).join(' | ')} | class <component> | ready <component>`, code: 2 };
  const { settings: found, faults } = settings.read(process.cwd());
  if (faults.length) return report({ faults, notes: [] });
  const r = await CHECKS[name](process.cwd(), found);
  return report({ ...r, ...allow(r, found.exceptions, name) });
}

module.exports = { ready };
if (require.main === module) speak(main);
