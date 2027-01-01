'use strict';
// The SEO pack as a project uses it: standard for its two traits, and run by `wz check --final` with the real browser. All 13 planted faults of the
// sample application are found, and the clean one stays quiet.
const test = require('node:test'), assert = require('assert');
const fs = require('fs'), path = require('path');
const { git } = require('./helpers.js');
const { claimed } = require('./claimed-project.js');
const { component } = require('./pack-project.js');
const { real } = require('./real-engines.js');
const { lacking, missed } = require('./interface-project.js');
const { FAULTS: ALL, sample } = require('./sample-app/faults.js');
const packs = require('../core/packs.js'), { compare } = require('../core/gaps.js');

const FAULTS = ALL.filter(f => ['R6-31', 'R6-32'].includes(f.requirement)), TRAITS = ['public-website', 'closed-website'];
// Faults that hide each other stand apart: a page that is closed to search is not looked at any further, and a copy is open in one way only.
const APPS = { clean: [], one: ['page-gone', 'no-description', 'broken-data', 'copy-open', 'desk-in-sitemap'], two: ['one-title-for-all', 'text-only-by-script', 'sitemap-forgets', 'languages-one-way', 'copy-only-robots'], three: ['address-of-the-start-page', 'robots-against-sitemap'], four: ['noindex-left-over'] };

test('the SEO pack is standard for the two traits of a website and for nothing else', () => {
  const shipped = new Map(packs.shipped().filter(e => e.id === 'seo').map(e => [e.id, e]));
  assert.deepEqual(shipped.get('seo').errors, []);
  const says = (trait, own) => compare({ components: [component('x', { traits: [trait], packs: own })] }, shipped).warnings.length;
  assert.deepEqual([...TRAITS, 'interface', 'public-access'].map(t => says(t, [])), [1, 1, 0, 0]);
  assert.deepEqual(TRAITS.map(t => says(t, ['seo'])), [0, 0]);
});

test('the SEO pack through wz check: 13 of 13 planted faults, a quiet clean application, and a site that does not start is not checked', { skip: lacking() }, async t => {
  assert.deepEqual(Object.values(APPS).flat().sort(), FAULTS.map(f => f.id).sort());
  const ids = [...Object.keys(APPS), 'silent'], p = await claimed(t, [], {
    change(profile, folder) {
      profile.components = ids.map(id => component(id, { packs: ['seo'], traits: ['public-website'] }));
      for (const id of ids) sample(path.join(folder, id), APPS[id] ?? []);
      const file = path.join(folder, 'silent', 'seo.json'), { site, ...rest } = JSON.parse(fs.readFileSync(file, 'utf8'));
      fs.writeFileSync(file, JSON.stringify(rest));
    },
    files: Object.fromEntries(ids.map(id => [`${id}/news.txt`, 'new\n'])),
  });
  real.install(p.home, 'browser');
  const done = await p.final(), of = (check, id) => done.data.results.find(r => r.check === `seo.${check}.${id}`), said = r => fs.readFileSync(r.log, 'utf8');
  assert.deepEqual(done.data.results.filter(r => !r.log && !r.check.endsWith('.silent')).map(r => `${r.check}: ${r.reason}: ${r.message}`), [], 'each check ran');
  let found = 0;
  for (const [id, faults] of Object.entries(APPS)) for (const check of ['found', 'hidden']) {
    const own = faults.filter(f => FAULTS.find(x => x.id === f).check === check), r = of(check, id), text = said(r);
    assert.deepEqual([r.result, missed(own, text)], [own.length ? 'failed' : 'passed', []], `${check}, ${id}: ${r.message}\n${text}`);
    found += own.length;
  }
  assert.equal(found, 13);
  for (const check of ['found', 'hidden']) assert.deepEqual([of(check, 'silent').result, of(check, 'silent').reason], ['not_run', 'missing_need: seo/site/silent'], of(check, 'silent').message);
  assert.equal(git(p.cwd, 'status', '--porcelain'), '', 'nothing is left in the project');
});
