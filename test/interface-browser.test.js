'use strict';
// A browser that does not start in time is started again, and nothing else is repeated. The browser here is a script that writes down each call.
const test = require('node:test'), assert = require('assert');
const fs = require('fs'), path = require('path');
const { tempFolder } = require('./helpers.js');
const { withPages } = require('../packs/interface/browser.js');

const NOT_STARTED = 'Auto-launch failed: Timed out after 30000ms waiting for Chrome to start';
const BROWSER = `
const fs = require('fs'), path = require('path'), at = path.join(__dirname, 'calls.json'), calls = JSON.parse(fs.readFileSync(at)), errors = JSON.parse(fs.readFileSync(path.join(__dirname, 'errors.json')));
const word = process.argv.includes('close') ? 'close' : 'batch', error = errors[calls.filter(c => c === 'batch').length];
fs.writeFileSync(at, JSON.stringify([...calls, word]));
if (word === 'batch') { console.log(JSON.stringify([error ? { index: 0, success: false, error } : { index: 0, success: true, result: { result: 'here' } }])); process.exitCode = error ? 1 : 0; }`;

// What the browser says to each start, and then { answer or error, calls }.
async function opened(t, errors) {
  const folder = tempFolder(t);
  fs.mkdirSync(path.join(folder, 'site'));
  for (const [file, text] of Object.entries({ 'site/index.html': '<p>Hello</p>', 'browser.js': BROWSER, 'calls.json': '[]', 'errors.json': JSON.stringify(errors) })) fs.writeFileSync(path.join(folder, file), text);
  const before = process.env.WZ_ENGINES;
  process.env.WZ_ENGINES = JSON.stringify({ browser: { words: [process.execPath, path.join(folder, 'browser.js')], env: process.env } });
  t.after(() => { if (before === undefined) delete process.env.WZ_ENGINES; else process.env.WZ_ENGINES = before; });
  const end = await withPages(folder, { site: { folder: 'site' }, pages: ['/'] }, ask => ask([['eval', '1']])).then(([answer]) => ({ answer }), e => ({ error: e.message }));
  return { ...end, calls: JSON.parse(fs.readFileSync(path.join(folder, 'calls.json'), 'utf8')) };
}

test('a browser that does not start in time is started again', async t => {
  assert.deepEqual(await opened(t, [NOT_STARTED, NOT_STARTED]), { answer: 'here', calls: ['batch', 'close', 'batch', 'close', 'batch', 'close'] });
});

test('after three starts the check says why it could not finish', async t => {
  const r = await opened(t, [NOT_STARTED, NOT_STARTED, NOT_STARTED, NOT_STARTED]);
  assert.match(r.error, /Auto-launch failed: Timed out/); assert.equal(r.calls.filter(c => c === 'batch').length, 3);
});

test('every other failure counts at once', async t => {
  const r = await opened(t, ['net::ERR_CONNECTION_REFUSED']);
  assert.match(r.error, /ERR_CONNECTION_REFUSED/); assert.deepEqual(r.calls, ['batch', 'close']);
});

test('a port that no browser opens is given back, and another one is taken', async () => {
  const { EventEmitter } = require('events'), { listen } = require('../packs/common/product.js'), ports = [6665, 10080, 50123], closed = [];
  const server = Object.assign(new EventEmitter(), { listen(_, host, done) { this.port = ports.shift(); setImmediate(done); }, address() { return { port: this.port }; }, close(done) { closed.push(this.port); done(); } });
  assert.equal(await listen(server), 50123); assert.deepEqual(closed, [6665, 10080]);
});
