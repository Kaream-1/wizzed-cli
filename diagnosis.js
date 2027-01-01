'use strict';
const fs = require('fs'), os = require('os'), path = require('path'), { spawnSync } = require('child_process');
const { real } = require('./test/real-engines.js'), { sample } = require('./test/sample-app/faults.js');
const wait = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const env = { ...process.env, ...await real.given({ after() {} }, ['browser']) }; Object.assign(process.env, env);
  const own = JSON.parse(env.WZ_ENGINES).browser, folder = path.dirname(own.words.find(w => w.endsWith('agent-browser.exe')));
  const all = () => new Map(fs.readdirSync(folder, { recursive: true, withFileTypes: true }).filter(e => e.isFile()).map(e => path.join(e.parentPath, e.name)).map(f => [f, fs.statSync(f).mtimeMs]));
  const first = all();
  const app = fs.mkdtempSync(path.join(os.tmpdir(), 'app-')); sample(app, []);
  fs.writeFileSync(path.join(app, 'wizzed.json'), '{}');
  const { withPages } = require('./packs/interface/browser.js'), site = { run: ['node', 'server.js', '{port}'] };
  const ways = {
    found: () => spawnSync(process.execPath, [path.resolve('packs/seo/check.js'), 'found'], { cwd: app, env, encoding: 'utf8' }).stdout.split('\n').slice(-3).join(' '),
    hidden: () => spawnSync(process.execPath, [path.resolve('packs/seo/check.js'), 'hidden'], { cwd: app, env, encoding: 'utf8' }).stdout.split('\n').slice(-3).join(' '),
    neverOpened: () => withPages(app, { site, pages: ['/'] }, async () => 'nothing asked'),
    blankOnce: () => withPages(app, { site, pages: ['/'] }, async b => JSON.stringify(await b([['open', 'about:blank'], ['eval', '1+1']]))),
    blankAndWait: () => withPages(app, { site, pages: ['/'] }, async b => { const r = await b([['open', 'about:blank'], ['eval', '1+1']]); await wait(4000); return JSON.stringify(r); }),
    pageOnce: () => withPages(app, { site, pages: ['/en/'] }, async (b, at) => JSON.stringify(await b([['open', `${at}/en/`], ['eval', '1+1']]))),
    pageAndWait: () => withPages(app, { site, pages: ['/en/'] }, async (b, at) => { const r = await b([['open', `${at}/en/`], ['eval', '1+1']]); await wait(4000); return JSON.stringify(r); }),
  };
  for (const round of [1, 2, 3]) for (const [name, work] of Object.entries(ways)) {
    let said; try { said = await work(); } catch (e) { said = `ERROR ${e.message}`; }
    await wait(1500);
    const now = all(), changed = [...now].filter(([f, t]) => first.get(f) !== t).map(([f]) => f), gone = [...first.keys()].filter(f => !now.has(f));
    console.log(`\n== ${round} ${name}: ${changed.length} new or changed, ${gone.length} gone | ${String(said).slice(0, 160)}`);
    for (const f of changed) { console.log(`-- ${path.relative(folder, f)}\n${fs.readFileSync(f, 'utf8').slice(0, 1500)}`); if (!first.has(f)) fs.rmSync(f, { force: true }); }
  }
})().catch(e => { console.error(e); process.exitCode = 1; });
