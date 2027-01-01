'use strict';
// The interface pack as a project uses it: named for its components and run by `wz check --final`, with the real engines. All planted
// faults of the sample application are found, the clean one stays quiet, and what does not run in a browser is named as not checked.
const test = require('node:test'), assert = require('assert');
const fs = require('fs'), path = require('path');
const { claimed } = require('./claimed-project.js');
const { component } = require('./pack-project.js');
const { real } = require('./real-engines.js');
const { ENGINES, lacking, missed, setIn } = require('./interface-project.js');
const { FAULTS: ALL, sample } = require('./sample-app/faults.js');

const CHECKS = ['design-file', 'translations', 'accessibility', 'design-used', 'directions'], FAULTS = ALL.filter(f => CHECKS.includes(f.check)), WITH_PAGES = CHECKS.slice(2);
// A trap ends the walk with the keyboard, what moves by a script is named only where no style explains the motion, and a long text fits
// again where another fault takes the padding of the button away. The faults of the design file, and a library that the page would fetch
// from the network, stand where no page is opened.
const ALONE = ['keyboard-trap', 'moves-by-script', 'long-text-cut-off'], OUTSIDE = ['broken-reference', 'weak-pair', 'no-library-named', 'library-from-an-address'];
const APPS = { clean: [], planted: FAULTS.map(f => f.id).filter(id => ![...ALONE, ...OUTSIDE].includes(id)), alone: ALONE, outside: OUTSIDE };

test('the interface pack through wz check: 28 of 28 planted faults, a quiet clean application, and nothing silent about what was not checked', { skip: lacking() }, async t => {
  const p = await claimed(t, [], {
    change(profile, folder) {
      profile.components = Object.keys(APPS).map(id => component(id, { packs: ['interface'] }));
      for (const [id, faults] of Object.entries(APPS)) sample(path.join(folder, id), faults);
      setIn(path.join(folder, 'planted'), { pages: ['/en/', '/en/books/1', '/ar/books/1'] });
      setIn(path.join(folder, 'alone'), { pages: ['/en/', '/ar/books/1'] });
      setIn(path.join(folder, 'outside'), { runsIn: 'other', site: undefined, pages: undefined });
    },
    files: Object.fromEntries(Object.keys(APPS).map(id => [`${id}/news.txt`, 'new\n'])),
  });
  for (const id of ENGINES) real.install(p.home, id);
  const done = await p.final(), of = (check, app) => done.data.results.find(r => r.check === `interface.${check}.${app}`), said = r => fs.readFileSync(r.log, 'utf8');

  for (const check of CHECKS) assert.equal(of(check, 'clean').result, 'passed', `${check}: ${of(check, 'clean').message}\n${said(of(check, 'clean'))}`);

  let found = 0;
  for (const [app, faults] of Object.entries(APPS)) for (const check of CHECKS) {
    const ids = faults.filter(id => FAULTS.find(f => f.id === id).check === check);
    if (!ids.length) continue;
    const r = of(check, app), text = said(r);
    assert.deepEqual([r.result, r.exitCode, missed(ids, text)], ['failed', 1, []], `${check}, ${app}:\n${text}`);
    found += ids.length;
  }
  assert.equal(found, 28);

  for (const check of WITH_PAGES) {
    const r = of(check, 'outside');
    assert.deepEqual([r.result, r.reason], ['not_run', 'missing_need: interface/pages/outside'], r.message);
    assert.match(r.message, /does not run in a browser, and the pack has no tool for it yet/);
  }
  assert.equal(done.exitCode, 1);
});
