'use strict';
// Wizzed's own profile. Node leaves out a test file that is not there and still ends with 0, so a renamed file would drop out of a check unseen.
const test = require('node:test'), assert = require('assert');
const fs = require('fs'), path = require('path');
const { root } = require('./helpers.js');

test('profile: every test file that a check of Wizzed names is there', () => {
  const { checks } = JSON.parse(fs.readFileSync(path.join(root, 'wizzed.json'), 'utf8')), named = checks.flatMap(c => c.run.filter(w => w.startsWith('test/')));
  assert.ok(named.includes('test/profile.test.js'), 'the check "security" no longer runs this test');
  assert.deepEqual(named.filter(f => !fs.existsSync(path.join(root, f))), []);
});
