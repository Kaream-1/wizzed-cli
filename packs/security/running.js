'use strict';
// The running product in two steps (R6-33). Step 1 observes, step 2 attacks and needs the permission of the owner (R6-22). The report says which
// step ran and what nobody tested.
const fs = require('fs'), path = require('path');
const { randomBytes } = require('crypto');
const { run } = require('../common/product.js');
const { isPages } = require('../common/settings.js');
const { clientFor } = require('./client.js');
const permission = require('./permission.js');

const NEVER = 'Not tested in any case: steps in the wrong order, chains of several weaknesses, load, the computer and the network around the product';
const OTHERS = ['seo.json', 'interface.json'];
const other = (folder, file) => { try { return JSON.parse(fs.readFileSync(path.join(folder, file), 'utf8').replace(/^\uFEFF/, '')); } catch { return null; } };

// Where the product comes from: what security.json says, otherwise what the component already told another pack. { site, pages } or null
function placeOf(folder, settings) {
  if (settings?.running) return { pages: ['/'], ...settings.running };
  for (const file of OTHERS) { const s = other(folder, file); if (isPages(s?.site) && s.site.run) return { site: s.site, pages: Array.isArray(s.pages) && s.pages.length ? s.pages : ['/'] }; }
  return null;
}

async function running(folder, settings) {
  const place = placeOf(folder, settings), attacks = settings?.attacks;
  if (!place) return { faults: [], notes: [`nobody looked at the running product: security.json does not say under "running" how it starts. ${NEVER}`], last: 'step 1 and step 2 did not run' };
  const address = place.site.run ? permission.HERE : place.site.address, given = address !== permission.HERE || attacks || process.env.WZ_BASE ? await permission.read(folder) : null;
  const known = [other(folder, 'seo.json')?.address].filter(a => typeof a === 'string' && URL.canParse(a));
  // Everything is judged before the first request.
  for (const action of ['observe', ...attacks ? ['attack-test'] : []]) { const why = permission.refusal(given, action, address, known); if (why) throw new Error(`refused: ${why}`); }
  if (attacks && (address !== permission.HERE || place.site.address)) throw new Error('refused: the attacks go only against a copy that wz starts itself on a free port. Name it under "running" with "{port}"');

  const closed = permission.offLimits(given), password = randomBytes(18).toString('base64url');
  const product = place.site.run ? await run(place.site, folder, place.pages[0], { WZ_TEST_PASSWORD: password }) : { address, close() {} };
  try {
    const client = clientFor(product.address, { closed }), one = await require('./observe.js').observe(client, place.pages, closed);
    const two = attacks ? await require('./attack.js').attack(client, attacks, password) : null, say = t => t.replaceAll(password, '(the password)');
    const missing = attacks ? NEVER : `Step 2 did not run, because security.json describes no "attacks". So nobody tested whether one account reaches what belongs to another, whether a session ends, and what a visitor can smuggle in. ${NEVER}`;
    return { faults: [...one.faults, ...two?.faults ?? []].map(say), notes: [...one.notes, ...two?.notes ?? [], missing].map(say), last: [one.last, ...two ? [two.last] : ['step 2, attacking, did not run']].join('\n') };
  } finally { product.close(); }
}

module.exports = { running, placeOf };
