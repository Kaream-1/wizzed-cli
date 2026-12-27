'use strict';
// R2-30: what the used review does not look at is listed under notChecked.
const test = require('node:test'), assert = require('assert');
const fs = require('fs'), path = require('path');
const { texts, leftOutOf } = require('../core/security-pass.js');
const answers = require('../core/security-answer.js');
const { reviewable, answer, secure } = require('./review-project.js');
const { root } = require('./helpers.js');

// The review that the first supported agent brings along publishes such a list. Shortened, and in the form that a text needs here.
const OTHER = ['# Security review', '', '## What this review does not look at', '- Denial of service, or running out of memory', '- Secrets on the disk,', '  if they are protected otherwise', '- Missing limits for the number of requests', '', '## Form', '- not part of the list'].join('\n');
test('T2-30: the exclusions that another review publishes appear, each one', () => {
  const { leftOut } = texts(OTHER), { value, homeless } = answers.read(JSON.stringify(secure({ notChecked: ['the old part'] })), { lines: () => null });
  assert.deepEqual(leftOut, ['Denial of service, or running out of memory', 'Secrets on the disk, if they are protected otherwise', 'Missing limits for the number of requests']);
  assert.deepEqual(answers.judge({ value, homeless }, null, { unseen: ['logo.png: not a text'], leftOut }).notChecked, [...leftOut, 'logo.png: not a text', 'the old part']);
});
test('T2-30: a text that does not say it cannot be used', () => {
  for (const text of ['# Security review\n- all', '## What this review does not look at\n\n## Next\n- a']) assert.throws(() => leftOutOf(text), { code: 'NO_LIMITS_NAMED', exitCode: 4 });
});
test('T2-30: the record and the page of a real run name them, also if the reviewer says nothing', async t => {
  const own = leftOutOf(fs.readFileSync(path.join(root, 'skills/security/SKILL.md'), 'utf8')), p = await reviewable(t, { files: { 'src.txt': 'password\n' }, change: x => { x.classes.careful = ['src.txt']; } });
  const r = await p.review(answer());
  assert.ok(own.length >= 5);
  assert.deepEqual(r.data.security.notChecked, own);
  assert.ok((await p.wz(['review', '--page'], p.env)).data.warnings.some(w => w.text.startsWith(`Not checked by the security pass: ${own[0]}`)));
});
