'use strict';
// R2-44, the part of wz: the reviewer gets the documents that concern the change, also those it did not touch. What a real reviewer finds
// in the four planted cases stands in the record of the test frame.
const test = require('node:test'), assert = require('assert');
const fs = require('fs'), path = require('path');
const { reviewable } = require('./review-project.js');
const { reviewers } = require('./real-reviews.js');

test('T2-44: an untouched document that names a changed value comes first', async t => {
  const put = (at, file, text) => { fs.mkdirSync(path.dirname(path.join(at, file)), { recursive: true }); fs.writeFileSync(path.join(at, file), text); };
  const p = await reviewable(t, {
    change(profile, at) {
      profile.documents = [{ paths: ['docs/**', 'README.md'], kinds: ['use'], components: [profile.components[0].id] }];
      put(at, 'src.js', 'const LIMIT = 30;\n'); put(at, 'docs/limits.md', '# Limits\n\nAt most 30 rows are shown.\n'); put(at, 'docs/colours.md', '# Colours\n\nBlue.\n');
    }, files: { 'src.js': 'const LIMIT = 20;\n' } });
  const { data } = await p.packet(), first = data.documents.first.map(d => d.file);
  assert.ok(first.includes('docs/limits.md') && !first.includes('docs/colours.md'), JSON.stringify(data.documents));
  assert.deepEqual(data.documents.first.find(d => d.file === 'docs/limits.md').names, ['30']);
  assert.ok(data.documents.others.includes('docs/colours.md'));
});

test('T2-44: real reviewers name the four planted faults and leave two refactorings alone', () => {
  reviewers('extend', ['default-value', 'false-sentence', 'wrong-example', 'option-without-text']);
  reviewers('quiet-filter', ['quiet-filter']);
  reviewers('quiet-move', ['quiet-move']);
});
