'use strict';
// The checks of the security pack. usage: check.js code | level | running, in the folder of the component
const settings = require('./settings.js');
const { allow, report, speak } = require('../common/settings.js');

const CHECKS = {
  code: folder => require('./code.js').search(folder),
  async level(folder, found) { const { stand, traitsOf } = require('./level.js'); return stand(folder, found, traitsOf(folder)); },
  running: (folder, found) => require('./running.js').running(folder, found),
};

async function main([name]) {
  if (!Object.hasOwn(CHECKS, name)) return { text: `usage: check.js ${Object.keys(CHECKS).join(' | ')}`, code: 2 };
  const { settings: found, faults } = settings.read(process.cwd());
  if (faults.length) return report({ faults, notes: [] });
  const r = await CHECKS[name](process.cwd(), found);
  return report({ ...r, ...allow(r, found?.exceptions, name) });
}

if (require.main === module) speak(main);
