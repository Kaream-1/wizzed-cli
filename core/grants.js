'use strict';
// What the owner allowed beyond a mandate by answering a card (Spec 03, section 3.5): once, and for exactly this step. A grant for a package holds only
// for the package as it was shown, word for word. With any other text it is outside the mandate again.
const { createHash } = require('crypto');

const sumOf = pack => createHash('sha256').update(JSON.stringify(pack)).digest('hex');
const NONE = { packages: [], files: [], count: 0, replans: 0, share: [] };

// All grants of one objective, from the decisions of the project.
function grantsOf(decisions, id) {
  const all = decisions.filter(d => d.type === 'mandate' && d.by === 'owner' && d.decision === 'accept' && d.details.objective === id && d.details.grants).map(d => ({ ...d.details.grants, at: d.at }));
  return {
    packages: all.flatMap(g => g.packages ?? []), files: all.flatMap(g => g.files ?? []), count: Math.max(0, ...all.map(g => g.count ?? 0)),
    replans: all.reduce((n, g) => n + (g.replans ?? 0), 0), share: all.flatMap(g => g.share ? [{ percent: g.share, at: g.at }] : []),
  };
}
const holds = (list, pack) => list.filter(g => g.package === pack.id && g.sha256 === sumOf(pack));

// Whether the owner allowed this package as it stands in the plan.
const allowed = (grants, pack) => holds((grants ?? NONE).packages, pack).length > 0;
// The files with parts from elsewhere that this package may change.
const filesFor = (grants, pack) => holds((grants ?? NONE).files, pack).flatMap(g => g.paths);

module.exports = { NONE, sumOf, grantsOf, allowed, filesFor };
