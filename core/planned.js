'use strict';
// A package of an objective has no file of its own: the plan holds it (Spec 03, section 3.2). Its work is compared with the branch of the objective and
// not with the target branch, because what it needs is there.
const { approvals } = require('./approval.js');
const { sumOf: packageFileOf } = require('./grants.js');
const objectives = require('./objectives.js');
const packages = require('./packages.js');

// `at` with { objective, planned: id → package, against: { branch, commit } } if this package belongs to an approved objective whose branch exists;
// otherwise `at` as it is. Then also its mandate, what the owner allowed beyond it, and `mates`: the names of all packages of the objective. A package with a file of its own is never looked for in a plan.
async function placed(at, name) {
  const here = at.commit ?? at.target.commit;
  if (at.objective || await packages.read(at.root, at.target.commit, name).catch(() => true) || await packages.read(at.root, here, name).catch(() => true)) return at;
  const known = await approvals({ ...at, commit: here }), own = known.packages.find(p => p.package === name && p.objective && p.approved);
  const branch = own && objectives.branchOf(own.objective), commit = own && known.heads.get(`refs/heads/${branch}`);
  if (!commit) return at;
  return { ...at, objective: own.objective, planned: new Map(known.packages.filter(p => p.objective && p.approved).map(p => [p.package, p.value])), against: { branch, commit },
    contract: known.objectives.find(o => o.id === own.objective).contract, mandate: known.objectives.find(o => o.id === own.objective).contract.mandate, grants: known.grants.get(own.objective), mates: new Set(known.packages.filter(p => p.objective === own.objective).map(p => p.package)) };
}

// packageFileOf: the checksum of a planned package takes the place of the file's. A changed plan begins the count of failures again.

module.exports = { placed, packageFileOf };
