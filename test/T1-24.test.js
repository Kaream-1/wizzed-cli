'use strict';
// R1-24: paths with spaces and non-English letters work. npm test runs the full test set in such a folder (run.js);
// this test makes sure that it really was one.
const test = require('node:test'), assert = require('assert');
const { root, tempFolder } = require('./helpers.js');

const odd = folder => folder.includes(' ') && /[^\x00-\x7F]/.test(folder);
test('T1-24 the test set runs in a folder with spaces and non-English letters', { skip: !odd(root) && 'only with npm test' }, t => {
  assert.ok(odd(tempFolder(t)), 'the temporary folders too');
});
