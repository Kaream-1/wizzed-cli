'use strict';
// Loaded before wz by some tests: another list of engines (TEST_ENGINES) and another answer about weaknesses (TEST_WEAKNESSES).
const fs = require('fs'), read = fs.readFileSync, { TEST_ENGINES: list, TEST_WEAKNESSES: known } = process.env;
if (list) fs.readFileSync = (file, ...more) => /[\\/]engines[\\/]engines\.json$/.test(String(file)) ? list : read(file, ...more);
globalThis.fetch = async (address, { body } = {}) => {
  if (!known) throw Object.assign(new TypeError('fetch failed'), { cause: { code: 'ENOTFOUND' } });
  const all = JSON.parse(known), id = String(address).split('/vulns/')[1];
  return Response.json(id ? all.find(w => w.id === id) : { results: JSON.parse(body).queries.map(q => ({ vulns: all.filter(w => w.of === q.package.name).map(w => ({ id: w.id })) })) });
};
