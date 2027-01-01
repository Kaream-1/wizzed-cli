'use strict';
// A failure that an earlier package of this project had already (R12-06): its cause and its repair go to the session that repairs or diagnoses, as a
// hypothesis with its source. The same words can have another cause, so the session proves it first. A lesson that is not finished is never used here.
const { WzError } = require('./envelope.js');
const { commitsSince } = require('./branch.js');
const history = require('./history.js');
const outcome = require('./outcome.js');
const { oneLine } = require('./packet.js');
const { failuresOf, printOf } = require('./lessons.js');

const MOST = 3, REVIEW = 'review';
// A finding is known by its place and its claim; the outcome keeps only the claim.
const same = (f, print) => f.what === REVIEW ? print.endsWith(`:${f.fingerprint}`) : printOf(f) === print;

// `past`: what failed in this package, from core/failure.js. → entries for its packet, the newest source first
async function entries({ root, profile: { project } }, name, past) {
  const prints = past.findLast(f => f.class === 'F3')?.prints ?? [];
  if (!prints.length) return [];
  let all;
  try { all = [...outcome.read(project).values()]; } catch (e) { if (e instanceof WzError) return []; throw e; } // wz doctor names a damaged file. It must not stop the work.
  const earlier = all.filter(o => o.package !== name && o.decision === 'accept').toSorted((a, b) => Date.parse(b.at) - Date.parse(a.at))
    .flatMap(o => { const f = failuresOf(o).findLast(x => x.repaired && prints.some(p => same(x, p))); return f ? [{ package: o.package, ...f }] : []; }).slice(0, MOST);
  const there = earlier.length ? await history.trees(root, [...new Set(earlier.flatMap(f => [f.commit, f.repaired]))]) : null;
  return Promise.all(earlier.map(async f => {
    const kept = there.has(f.commit) && there.has(f.repaired);
    // Without a diagnosis the repair itself may say the cause.
    const written = !f.cause && kept ? (await commitsSince(root, f.commit, f.repaired)).flatMap(c => /^Cause:[ \t]*(\S.*)$/im.exec(`${c.subject}\n${c.body}`)?.[1] ?? []).at(-1) : null;
    const cause = f.cause ? `Cause there, proven by a diagnose session: ${f.cause.path}: ${oneLine(f.cause.text, 300)}. Shown there by: ${oneLine(f.cause.command, 150)}` : written ? `Cause there, as its commit says: ${oneLine(written, 300)}` : 'Nobody wrote down its cause';
    return { section: 'Known failure', text: `${f.what} failed in the same way in ${f.package}. ${cause}. ${kept ? `What repaired it: git diff ${f.commit} ${f.repaired}` : 'Its commits are not here any more'}. This is a hypothesis: another cause can look the same. Confirm it here with a command of your own before you use it`,
      source: `outcome of ${f.package}`, known: 'hypothesis' };
  }));
}

module.exports = { entries };
