'use strict';
// The real engines for T2-11, T2-12, T2-31, T2-38, T2-40, T2-41, T3-31 and T6-04 to T6-35, and the tests of the packs. WZ_TEST_ENGINES names a folder with their files; without it those tests are left out.
//   node test/real-engines.js <folder>     fetches the files into it, as the installer does, and checks them
const fs = require('fs'), os = require('os'), path = require('path');
const IDS = ['secrets', 'weaknesses', 'workflows', 'impact', 'browser', 'desktop', 'design-file', 'rules', 'api-changes', 'api-service', 'provenance', 'code-weaknesses'], folder = process.env.WZ_TEST_ENGINES;

if (require.main === module) {
  // The files that an installation keeps lie in the home folder; here another folder takes its place.
  const [, , to] = process.argv;
  os.homedir = () => path.resolve(to);
  const { obtain } = require('../install/fetch.js'), engines = require('../core/engines.js');
  (async () => {
    for (const e of engines.list().engines.filter(x => IDS.includes(x.id))) for (const f of e.files.filter(x => x.system === engines.system)) console.log(`${e.name} ${e.version}: ${(await obtain(f)).from}`);
  })().catch(e => { console.error(e.message); process.exitCode = 1; });
} else {
  const engines = require('../core/engines.js'), { unpack } = require('../install/unpack.js'), { tempFolder } = require('./helpers.js');
  const real = module.exports.real = {
    skip: !folder && 'only with WZ_TEST_ENGINES',
    // Lays an engine into the home folder of a test, where wz looks for it.
    install(home, id) {
      const engine = engines.list().engines.find(e => e.id === id), place = path.join(home, '.wizzed', 'engines', id, engine.version);
      for (const f of engine.files.filter(x => x.system === engines.system)) unpack(fs.readFileSync(path.join(folder, '.wizzed', 'engines', 'files', f.sha256)), f, place);
    },
    // The variable with which wz hands these engines to a script of a pack.
    async given(t, ids) {
      const home = tempFolder(t), before = { HOME: process.env.HOME, USERPROFILE: process.env.USERPROFILE };
      for (const id of ids) real.install(home, id);
      Object.assign(process.env, { HOME: home, USERPROFILE: home });
      try { return await engines.forScript(ids, process.env); } finally { for (const [k, v] of Object.entries(before)) if (v === undefined) delete process.env[k]; else process.env[k] = v; }
    },
  };
}
