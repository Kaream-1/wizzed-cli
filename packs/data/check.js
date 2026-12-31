'use strict';
// The check of the data pack. usage: check.js rehearsal, in the folder of the component, or: check.js ready <component>
const settings = require('./settings.js');
const { allow, report, speak } = require('../common/settings.js');
const { capture } = require('../../core/process.js');

// Without a readable file the answer is "yes": then the check itself runs and names the fault.
async function ready(folder) {
  const kind = settings.read(folder).settings?.database?.kind;
  if (kind === 'other') return 'the pack cannot rehearse a change of this kind of database yet';
  if (kind === 'postgresql') try { if ((await capture(['docker', 'info', '--format', '{{.OSType}}'], { cwd: process.cwd(), timeout: 20_000 })).stdout.trim() !== 'linux') return 'Docker with Linux containers does not answer here, and the rehearsal starts PostgreSQL in one'; } catch { return 'Docker is not installed here, and the rehearsal starts PostgreSQL in a container'; }
  return 'a database for the rehearsal';
}

async function look(folder) {
  const { settings: found, faults } = settings.read(folder);
  if (faults.length) return { faults, notes: [] };
  const r = await require('./rehearse.js').rehearse(folder, found);
  return { ...r, ...allow(r, found.exceptions, 'rehearsal') };
}

async function main([name, component = '.']) {
  if (name === 'ready') return { text: await ready(component), code: 0 };
  if (name !== 'rehearsal') return { text: 'usage: check.js rehearsal | ready <component>', code: 2 };
  return report(await look(process.cwd()));
}

module.exports = { look, ready };
if (require.main === module) speak(main);
