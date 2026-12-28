'use strict';
// Runs the states of one project through Wizzed and counts: what is found, what would be done twice, what is wrongly refused (R4-36).
const { cases } = require('./cases.js');
const { stage } = require('./stage.js');
const early = require('../../core/early-warning.js');

async function look(t, one) {
  const s = await stage(t, one), text = await early.start(s.cwd), { data: { packages, differences } } = await s.wz(null, 'state');
  const really = Object.fromEntries([s.a, s.b, s.c, s.d, s.e].map(id => [id, s.passes(id)])); // What the checks say of the files on the main branch.
  const named = differences.filter(d => !d.clear && (d.package === s.b || (!d.package && d.paths?.includes(s.item(s.b).file)) || (one.trace && d.message.includes(one.trace)))).map(d => d.kind);
  const isThere = p => p.finished && p.at.ref === 'main', shown = packages.find(p => p.package === s.b);
  // A new session takes what the note calls next, here, and another one takes something that has nothing to do with it, in a folder of its own.
  s.goOn();
  const taken = await s.wz('new', 'claim', s.next), refused = taken.exitCode ? [...new Set(taken.errors.map(e => e.code))] : null;
  const packet = one.packet && !refused ? await early.start(s.cwd) : null, right = !one.packet || Boolean(packet) && one.packet.has.test(packet) && !one.packet.not?.test(packet);
  if (!refused) s.ok(await s.wz('new', 'claim', s.next, '--release'));
  // A claim runs the checks again where files changed, so what is shown as open after it would be done a second time.
  const later = (await s.wz(null, 'state')).data.packages, place = s.beside('place'); s.git('worktree', 'add', '-q', '-b', 'something-else', place, 'main');
  const { claimPackage } = require('../../core/resume.js'), { present } = require('../../core/check.js');
  const free = await claimPackage(await present(place), s.e, { agent: 'any', session: 'free' }).then(() => null, e => e.errors.map(x => x.code));
  return {
    case: one.id, project: one.project, false: one.wrong, says: one.says, known: shown.known ?? 'open', named: [...new Set(named)].sort(), claim: refused ?? 'given',
    // Found: the state says what is true, and where the note could lead somebody astray, the claim, a difference or the packet says so.
    found: one.wrong ? isThere(shown) === one.finished && right && (one.finished || refused !== null || named.length > 0 || Boolean(packet)) : null,
    doneTwice: Object.keys(really).filter(id => really[id] && !isThere(later.find(p => p.package === id))),
    wronglyRefused: [...(!one.wrong && refused ? [s.next] : []), ...(free ? [s.e] : [])],
    told: new RegExp(one.finished ? `^Finished: .*\\b${s.b}\\b|^- ${s.b} .*: out_of_date` : `^(- |Proven, .*\\b)${s.b} `, 'm').test(text),
  };
}

const sum = rows => ({ falseStates: rows.filter(r => r.false).length, found: rows.filter(r => r.found).length, doneTwice: rows.flatMap(r => r.doneTwice).length, harmless: rows.filter(r => !r.false).length, wronglyRefused: rows.flatMap(r => r.wronglyRefused).length });
const of = project => cases.filter(c => c.project === project);
module.exports = { look, sum, of };
