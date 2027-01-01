'use strict';
const fs = require('fs'), os = require('os'), path = require('path');
const { real } = require('./test/real-engines.js'), { sample } = require('./test/sample-app/faults.js');
const wait = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  Object.assign(process.env, await real.given({ after() {} }, ['browser']));
  const own = JSON.parse(process.env.WZ_ENGINES).browser, file = path.join(path.dirname(own.words.find(w => w.endsWith('agent-browser.exe'))), 'chrome-headless-shell-win64', 'debug.log');
  const app = fs.mkdtempSync(path.join(os.tmpdir(), 'app-')); sample(app, []);
  const site = { run: ['node', 'server.js', '{port}'] }, count = { old: 0, repaired: 0 }, runs = { old: 0, repaired: 0 };
  const text = fs.readFileSync('packs/interface/browser.js', 'utf8'); fs.writeFileSync('packs/interface/browser-old.js', text.replace('OPEN_AT_LEAST = 4_000', 'OPEN_AT_LEAST = 0'));
  const ways = { old: require('./packs/interface/browser-old.js').withPages, repaired: require('./packs/interface/browser.js').withPages };
  for (let i = 0; i < 12; i++) for (const name of ['old', 'repaired']) {
    await ways[name](app, { site, pages: ['/'] }, async b => b([['open', 'about:blank'], ['eval', '1+1']]));
    await wait(1000); runs[name]++;
    if (fs.existsSync(file)) { count[name]++; fs.rmSync(file, { force: true }); }
  }
  console.log('RESULT debug.log written', JSON.stringify({ count, runs }));
})().catch(e => { console.error(e); process.exitCode = 1; });
