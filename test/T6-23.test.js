'use strict';
// R6-23: one design file with colours, type, spacing and rules, which names the one component library.
const test = require('node:test'), assert = require('assert');
const fs = require('fs'), path = require('path');
const { tempFolder } = require('./helpers.js');
const { real } = require('./real-engines.js');
const { laid, planted, missed } = require('./interface-project.js');
const { libraryOf } = require('../packs/interface/design.js');
const { read } = require('../packs/interface/settings.js');

test('T6-23 three planted defects are found, and a sound design file passes', { skip: real.skip }, async t => {
  const look = await laid(t, ['design-file']), ids = planted('R6-23', 'design-file');
  assert.equal(ids.length, 3);
  const [bad, clean] = await Promise.all([look(ids, 'design-file'), look([], 'design-file')]);
  assert.deepEqual([missed(ids, bad.text), bad.code], [[], 1], bad.text);
  assert.deepEqual([clean.code, /^fault:/m.test(clean.text)], [0, false], clean.text);
});

test('T6-23 the component library stands in the head of the design file only', () => {
  assert.equal(libraryOf('---\r\nname: x\r\ncomponent-library: "Ant Design"\r\n---\r\n'), 'Ant Design');
  assert.equal(libraryOf('---\nname: x\n---\ncomponent-library: bulma\n'), null);
});

test('T6-23 interface.json: what is missing or wrong is named with its field', t => {
  const folder = tempFolder(t), write = x => fs.writeFileSync(path.join(folder, 'interface.json'), typeof x === 'string' ? x : JSON.stringify(x)), says = x => { write(x); return read(folder).faults.join('\n'); };
  const good = { schemaVersion: 1, runsIn: 'browser', design: 'DESIGN.md', site: { folder: 'out' }, pages: ['/'] };
  assert.match(read(folder).faults.join(), /interface\.json is missing/);
  assert.equal(says(good), '');
  assert.equal(says({ schemaVersion: 1, runsIn: 'other', design: 'DESIGN.md' }), '');
  for (const [part, value] of [['cannot be read', '{'], ['design must', { ...good, design: '../DESIGN.md' }], ['site must', { ...good, site: { run: ['node', 'x.js'] } }], ['site must', { ...good, site: { run: ['x'], address: 'https://example.invalid' } }],
    ['pages is missing', { ...good, pages: undefined }], ['texts must', { ...good, texts: { en: 'en.json' } }], ['exceptions must', { ...good, exceptions: [{ check: 'directions', finding: 'x' }] }], ['"page" is an unknown field', { ...good, page: 1 }]]) assert.match(says(value), new RegExp(part));
});
