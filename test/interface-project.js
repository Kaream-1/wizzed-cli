'use strict';
// The checks of the interface pack on the sample application, with the real engines. `laid(t)` gives look(ids, check, pages): it writes the
// application with these planted faults and runs one check of the pack on it, with what wz would hand over. { code, text }
const { spawn, spawnSync } = require('child_process');
const fs = require('fs'), path = require('path');
const { root, tempFolder } = require('./helpers.js');
const { real } = require('./real-engines.js');
const { FAULTS, sample } = require('./sample-app/faults.js');
const engines = require('../core/engines.js');

const ENGINES = ['browser', 'design-file'], CHECK = path.join(root, 'packs', 'interface', 'check.js');

// On Linux the browser needs libraries of the system, which wz does not bring (docs/operate.md).
function lacking() {
  if (real.skip || process.platform !== 'linux') return real.skip;
  const has = spawnSync('ldconfig', ['-p'], { encoding: 'utf8' }).stdout ?? '', gone = ['libnss3.so', 'libatk-1.0.so.0', 'libgbm.so.1'].filter(n => !has.includes(n));
  return gone.length ? `this computer has no ${gone.join(', ')}` : false;
}

// Changes fields of the interface.json in a folder. One without a value goes away.
function setIn(folder, more) {
  const file = path.join(folder, 'interface.json');
  fs.writeFileSync(file, JSON.stringify({ ...JSON.parse(fs.readFileSync(file, 'utf8')), ...more }));
}

async function laid(t, ids = ENGINES) {
  const home = tempFolder(t), before = { HOME: process.env.HOME, USERPROFILE: process.env.USERPROFILE };
  for (const id of ids) real.install(home, id);
  let given;
  Object.assign(process.env, { HOME: home, USERPROFILE: home });
  try { given = await engines.forScript(ids, process.env); } finally { for (const [k, v] of Object.entries(before)) if (v === undefined) delete process.env[k]; else process.env[k] = v; }
  return (planted, check, pages) => new Promise((resolve, reject) => {
    const cwd = sample(path.join(tempFolder(t), 'app'), planted), out = [];
    if (pages) setIn(cwd, { pages });
    const child = spawn(process.execPath, [CHECK, check], { cwd, env: { ...process.env, ...given }, windowsHide: true });
    for (const s of [child.stdout, child.stderr]) s.on('data', d => out.push(d));
    child.on('error', reject).on('close', code => resolve({ code, text: Buffer.concat(out).toString('utf8') }));
  });
}

const planted = (requirement, check) => FAULTS.filter(f => f.requirement === requirement && f.check === check).map(f => f.id);
// The faults that the output does not name.
const missed = (ids, text) => ids.filter(id => !FAULTS.find(f => f.id === id).says.test(text));

module.exports = { ENGINES, lacking, laid, setIn, planted, missed };
