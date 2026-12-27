'use strict';
// The file of a work package, .wizzed/packages/<id>.json (Spec 01, section 5.2).
const { EXIT, WzError } = require('./envelope.js');
const { fileAt } = require('./git.js');
const schemaCheck = require('./schema-check.js');

const CHECK = 'check:';

const parse = (text, label, id) => schemaCheck.parse('package', text, label, p => [
  ...(p.id === id ? [] : [{ path: 'id', message: `must be "${id}", like the name of the file` }]),
  ...p.acceptance.flatMap((a, i) => p.acceptance.findIndex(x => x.id === a.id) < i ? [{ path: `acceptance[${i}].id`, message: `"${a.id}" is already used` }] : []),
]);

// The package as it stands in a commit, or null if it has no file there.
async function read(root, commit, id) {
  const file = `.wizzed/packages/${id}.json`, text = await fileAt(root, commit, file);
  return text === null ? null : parse(text, file, id);
}

// The IDs of the checks that prove a criterion of the package. One that the profile does not have is an error.
function provingChecks(found, profile) {
  const names = [...new Set(found.acceptance.map(a => a.proof).filter(p => p.startsWith(CHECK)).map(p => p.slice(CHECK.length)))];
  const gone = names.filter(n => !profile.checks.some(c => c.id === n));
  if (gone.length) throw new WzError(EXIT.wrongUse, 'UNKNOWN_CHECK', `Package ${found.id} names a proof that the profile of the target branch does not have: ${gone.join(', ')}`);
  return names;
}

// Whether a text can be the name of a package.
function isId(text) {
  const { $defs } = schemaCheck.load('claim');
  return !schemaCheck.check({ $ref: '#/$defs/packageId', $defs }, text).length;
}

module.exports = { CHECK, isId, parse, read, provingChecks };
