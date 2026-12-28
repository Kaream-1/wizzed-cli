'use strict';
// R2-38 with real engines: a web page in a browser and a desktop program. The button is missing first, although the unit test passes; then it is there.
const test = require('node:test'), assert = require('assert');
const fs = require('fs'), path = require('path'), { spawnSync } = require('child_process');
const { real } = require('./real-engines.js');
const { reviewable, answer, node } = require('./review-project.js');
const engines = require('../core/engines.js');
const { page } = require('../engines/cases/browser.js');

const START = `const fs = require('fs'), path = require('path'), { spawnSync } = require('child_process'); fs.mkdirSync('out', { recursive: true });
const starter = id => { const { words: [program, ...fixed], env } = JSON.parse(process.env.WZ_ENGINES)[id]; return (words, { accept = [0] } = {}) => { const r = spawnSync(program, [...fixed, ...words], { env, encoding: 'utf8', timeout: 60000, windowsHide: true }); if (!accept.includes(r.status)) throw new Error(words[0] + ': ' + (r.error ?? r.stderr)); return r.stdout; }; };\n`;
const WEB = `${START}const run = starter('browser');
try { run(['open', require('url').pathToFileURL(path.resolve('product.html')).href]); run(['screenshot', path.resolve('out/product.png')]);
  run(['find', 'role', 'button', 'click', '--name', 'Export', '--exact']); if (!run(['get', 'text', 'body']).includes('3 rows exported')) throw new Error('nothing was exported');
} catch (e) { console.error(e.message); process.exitCode = 1; } finally { run(['close'], { accept: [0, 1] }); }`;
const DESKTOP = `${START}const { windowOf, start } = require(${JSON.stringify(path.join(__dirname, '..', 'engines', 'cases', 'desktop.js'))}), title = 'Wizzed test ' + process.pid, program = start(title, fs.readFileSync('product.txt', 'utf8').trim());
try { const w = windowOf(starter('desktop'), title); w.picture(path.resolve('out/product.png')); w.fill('Entry', 'Milk'); if (!w.press('Save') || !w.says('Stored: Milk')) { console.error('no button saves the entry'); process.exitCode = 1; } } finally { program.kill(); }`;

async function proves(t, { engine, script, file, missing, present }) {
  const criteria = [{ id: 'a1', statement: 'A button does what the user wants', proof: 'check:see' }], journey = { stage: 'journey', timeoutSeconds: 170, engines: [engine], pictures: ['out/*.png'] };
  const p = await reviewable(t, { ready: false, criteria, checks: [node('unit', ''), { ...node('see', '', journey), run: [process.execPath, 'see.js'] }], files: { 'see.js': script, [file]: missing } });
  real.install(p.home, engine);
  await p.final();
  assert.deepEqual(p.read().map(r => [r.check, r.result]).sort(), [['see', 'failed'], ['unit', 'passed']], 'the unit test alone is content');
  assert.deepEqual([(await p.review(answer())).errors[0].code, p.sessions().length], ['NOT_READY', 0]);
  const commit = p.commit({ [file]: present }), done = await p.final();
  assert.equal(done.exitCode, 0, JSON.stringify(done.errors) + (done.errors ?? []).map(e => /^Output: (.+)/.exec(e.hint ?? '')?.[1]).filter(Boolean).map(f => fs.readFileSync(f, 'utf8')).join());
  const r = await p.review(answer({ acceptance: [{ id: 'a1', visible: true, met: 'yes', why: 'The picture shows it', pictures: ['see/out/product.png'] }] })), [a] = r.data.review.acceptance;
  assert.deepEqual([r.data.review.commit, r.data.review.verdict, a.met, a.evidence.map(e => [e.kind, e.name])], [commit, 'pass', 'yes', [['check', 'see'], ['screenshot', 'see/out/product.png']]]);
}

// On Linux the browser needs libraries of the system, which wz does not bring (docs/operate.md).
function lacking() {
  if (real.skip || process.platform !== 'linux') return real.skip;
  const needed = ['libnss3.so', 'libatk-1.0.so.0', 'libgbm.so.1'], has = spawnSync('ldconfig', ['-p'], { encoding: 'utf8' }).stdout ?? '', gone = needed.filter(n => !has.includes(n));
  return gone.length ? `this computer has no ${gone.join(', ')}` : false;
}
test('T2-38: a web page in a real browser', { skip: lacking() }, t => proves(t, { engine: 'browser', script: WEB, file: 'product.html', missing: page('missing'), present: page('sound') }));
const windows = engines.list().engines.some(e => e.id === 'desktop' && engines.system in e.start);
test('T2-38: a desktop program', { skip: real.skip || (!windows && `the engine has no files for ${engines.system}`) }, t => proves(t, { engine: 'desktop', script: DESKTOP, file: 'product.txt', missing: 'missing\n', present: 'sound\n' }));
