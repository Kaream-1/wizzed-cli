'use strict';
// One device of claim-race.test.js: for each line { project, package, over } it claims at once, without a look before, and answers with one line.
const { claimOf } = require('../core/claim.js');
const shared = require('../core/shared-claim.js');
const device = process.argv[2];
require('readline').createInterface({ input: process.stdin }).on('line', async line => {
  const { over, ...which } = JSON.parse(line), claim = claimOf({ ...which, device, agent: 'any', session: device, branch: 'wz/race' }), from = Date.now();
  let result;
  try { await shared.take(claim, over); shared.settled(claim); result = 'won'; } catch (e) { result = e.code ?? String(e.stack); }
  process.stdout.write(JSON.stringify({ result, claimId: claim.claimId, ms: Date.now() - from }) + '\n');
});
