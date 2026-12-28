'use strict';
// R6-24: a second component library, values outside the design file, and motion in spite of "reduced motion".
const test = require('node:test'), assert = require('assert');
const fs = require('fs'), path = require('path');
const { tempFolder } = require('./helpers.js');
const { real } = require('./real-engines.js');
const { lacking, laid, planted, missed } = require('./interface-project.js');
const { secondLibraries } = require('../packs/interface/design.js');

test('T6-24 a second library is found, from a package and from an address', { skip: real.skip }, async t => {
  const look = await laid(t, ['design-file']), ids = planted('R6-24', 'design-file'), r = await look(ids, 'design-file');
  assert.equal(ids.length, 2);
  assert.deepEqual([missed(ids, r.text), r.code], [[], 1], r.text);
});

test('T6-24 values outside the design file and motion are found, and a clean application stays quiet', { skip: lacking() }, async t => {
  const look = await laid(t), ids = planted('R6-24', 'design-used');
  assert.equal(ids.length, 9);
  // What moves by a script is named only where no style already explains the motion, so it stands alone.
  const others = ids.filter(id => id !== 'moves-by-script');
  const [many, script, clean] = await Promise.all([look(others, 'design-used', ['/en/', '/en/books/1']), look(['moves-by-script'], 'design-used', ['/en/']), look([], 'design-used')]);
  assert.deepEqual([missed(others, many.text), many.code], [[], 1], many.text);
  assert.deepEqual([missed(['moves-by-script'], script.text), script.code], [[], 1], script.text);
  assert.deepEqual([clean.code, /^fault:/m.test(clean.text)], [0, false], clean.text);
});

test('T6-24 the library that the design file names is no second one, nor what it is built on', t => {
  const folder = tempFolder(t), needs = (...parts) => fs.writeFileSync(path.join(folder, 'package.json'), JSON.stringify({ dependencies: Object.fromEntries(parts.map(p => [p, '1'])) })), found = named => secondLibraries(folder, named).map(f => f.match(/library: (.*?) \(/)[1]);
  needs('@radix-ui/themes', '@radix-ui/react-dialog', 'react', 'bulma-like');
  assert.deepEqual([found('Radix Themes'), found('@radix-ui/themes')], [[], []]);
  assert.deepEqual(found('none').sort(), ['Radix Primitives', 'Radix Themes']);
  needs('bootstrap', 'antd');
  assert.deepEqual(found('Bootstrap'), ['Ant Design']);
  fs.mkdirSync(path.join(folder, 'node_modules', 'x'), { recursive: true }); fs.writeFileSync(path.join(folder, 'node_modules', 'x', 'package.json'), '{"dependencies":{"bulma":"1"}}');
  assert.deepEqual(found('Bootstrap'), ['Ant Design'], 'what a package brings for itself does not count');
});
