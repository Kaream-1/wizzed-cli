'use strict';
// R2-34: `tenants: several` counts like a risk fact with `yes`: a change on its paths is protected.
// The security pass itself comes with R2-28 in Phase 2; it reads this class.
const test = require('node:test'), assert = require('assert');
const { classify } = require('../core/class.js');
const sample = require('./sample-profile.js');

test('T2-34 the same change with "one" and with "several"', () => {
  const of = (tenants, paths, linked) => { const p = sample(); Object.assign(p.facts, { regulated: 'no', tenants }); if (linked) p.factPaths.tenants = linked; return classify(p, paths); };
  assert.equal(of('one', ['src/accounts/a.js'], ['src/accounts/**']).class, 'ordinary');
  assert.deepEqual(of('several', ['src/accounts/a.js'], ['src/accounts/**']),
    { class: 'protected', reasons: [{ class: 'protected', rule: 'facts.tenants is several', paths: ['src/accounts/a.js'] }] });
  assert.equal(of('several', ['src/b.js'], ['src/accounts/**']).class, 'ordinary');
  assert.equal(of('several', ['src/b.js']).class, 'protected', 'without paths: the whole project');
});
