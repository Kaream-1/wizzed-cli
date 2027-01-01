'use strict';
// What became of each decided package (Spec 02, section 3.11; R12-01, R12-02), worked out from evidence, journal, reviews and decisions. No model
// takes part, and nothing is counted while the work runs: whoever deletes the file gets the same content again. What nobody knows is "unavailable",
// and so is a sum with one unknown part. The last line with an ID counts.
const fs = require('fs'), path = require('path');
const { isDeepStrictEqual } = require('util');
const { EXIT, WzError } = require('./envelope.js');
const { home } = require('./config.js');
const { withLock } = require('./files.js');
const { ANSWERS, reasonOf } = require('./decide.js');
const evidence = require('./evidence.js');
const { FAILURE, classOf } = require('./failure.js');
const { counts } = require('./review-answer.js');
const fingerprint = require('./fingerprint.js');
const { lastKnown } = require('./git-settings.js');
const records = require('./records.js');
const schemaCheck = require('./schema-check.js');
const { rebuild } = require('./state.js');
const observed = require('./observed.js');

const UNKNOWN = 'unavailable', RUN = 'run-', TOKENS = ['input', 'output', 'cacheRead', 'cacheWrite'];
const known = x => x ?? UNKNOWN;
const sum = list => list.length && list.every(Number.isFinite) ? list.reduce((a, b) => a + b, 0) : UNKNOWN;
const fileOf = project => home('records', 'outcomes', `${project}.jsonl`);

// The last outcome of each package: id → outcome
function read(project) {
  const file = fileOf(project), found = new Map();
  let text;
  try { text = fs.readFileSync(file, 'utf8'); } catch (e) { if (e.code === 'ENOENT') return found; throw e; }
  text.split('\n').forEach((line, i) => {
    if (!line) return;
    try { const o = schemaCheck.parse('outcome', line, `${file}, line ${i + 1}`); found.set(o.id, o); } catch (e) {
      if (!(e instanceof WzError) || e.code === 'UNKNOWN_VERSION') throw e;
      throw new WzError(EXIT.wrongUse, 'DAMAGED_RECORD', e.message, 'Move the file away. wz review --outcomes works everything out again');
    }
  });
  return found;
}

// One session as the journal knows it. `end` is null if its wz ended before it did.
function sessionOf(start, end, notes) {
  const r = end?.result?.outcome ? end.result : null, note = notes.findLast(e => e.action === 'activity' && e.key === start.key)?.result;
  const tokens = end?.usage?.session?.tokens;
  return {
    id: start.key, step: r?.step ?? start.result?.step ?? (start.session.startsWith(RUN) ? 'build' : UNKNOWN), outcome: r?.outcome ?? 'cut_off', reason: r?.reason ?? null, byPerson: r?.outcome === 'stopped' && r.ended === 'stopped' && !r.silent, outside: r?.outside ?? false, never: Boolean(start.result?.goesOn && r?.began === false),
    agent: known(r?.agent), agentVersion: known(r?.version), model: known(r?.usedModel ?? r?.model), wizzed: known(r?.wizzed), skills: known(r?.had?.skills), packs: known(r?.had?.packs), lessons: known(r?.had?.lessons),
    refused: known(r?.refused ?? note?.refused), tokens: tokens ? Object.fromEntries(TOKENS.map(t => [t, tokens[t]])) : UNKNOWN, commit: start.commit,
  };
}

// The cause that a diagnose session proved after this failure, and before another one that is not the same: { path, line, text, command, evidence, lesson } or null
function causeOf(entries, print) {
  const notes = entries.filter(e => e.action === 'record' && e.key.startsWith(FAILURE)), last = notes.findLastIndex(e => e.result.prints?.includes(print));
  const d = last < 0 ? null : notes.slice(last + 1).find(e => e.result.diagnosis || e.result.class === 'F3')?.result.diagnosis;
  return d ? { path: d.path, line: d.line ?? null, text: d.cause, command: d.command, evidence: d.evidence, approach: d.approach, ...(d.lesson && { lesson: d.lesson }) } : null;
}

// `facts`: { decisions, journals, evidence, reviews, observed } of one package
function work(project, name, facts) {
  const last = facts.decisions.at(-1), until = Date.parse(last.at), before = x => Date.parse(x.at) <= until;
  const journals = facts.journals.filter(j => j.package === name), whole = journals.length > 0 && !journals.some(j => j.damage && !j.damage.half);
  const entries = journals.flatMap(j => j.entries.map(e => ({ ...e, claimId: j.claimId }))).filter(before).sort((a, b) => Date.parse(a.at) - Date.parse(b.at) || a.seq - b.seq);
  const starts = entries.filter(e => e.action === 'session-start' && e.phase === 'intent'), endOf = s => entries.find(e => e.action === s.action && e.phase === 'result' && e.key === s.key) ?? null;
  const sessions = starts.map(s => sessionOf(s, endOf(s), entries)), of = key => sessions.find(s => s.id === key);

  // Work that no wz started: its commit was checked for another holder than a run. Nobody knows how many sessions it took.
  const checked = entries.filter(e => e.action === 'check' && e.key.startsWith('final@')), byRun = new Set(checked.filter(e => e.session.startsWith(RUN)).map(e => e.commit));
  const byHand = [...new Map(checked.filter(e => !e.session.startsWith(RUN) && !byRun.has(e.commit)).map(e => [e.session, e])).values()];
  const proofs = facts.evidence.filter(r => r.package === name && r.ranIn === 'clean_copy' && !r.repeated && checked.some(e => e.claimId === r.claimId && e.commit === r.commit));
  for (const e of byHand) { const r = proofs.find(p => p.claimId === e.claimId); sessions.push({ id: e.session, step: 'build', outcome: UNKNOWN, agent: known(r?.agent), agentVersion: UNKNOWN, model: known(r?.model), wizzed: UNKNOWN, skills: UNKNOWN, packs: UNKNOWN, lessons: UNKNOWN, refused: UNKNOWN, tokens: UNKNOWN }); }

  // A planned change of session is no attempt, and neither is a limit of the plan (section 4.1). One that should have gone on and never began did nothing (R4-62).
  let attempts = 0, repairs = 0, failed = false;
  for (const e of entries) {
    if (e.action === 'session-start' && e.phase === 'intent' && of(e.key).step === 'build' && !of(e.key).never && !['changed', 'limit'].includes(of(e.key).outcome)) { attempts++; if (failed) repairs++; failed = false; }
    else if (e.phase === 'result' && ((e.action === 'check' && checked.includes(e) && e.exitCode === EXIT.problems) || (e.key.startsWith('review@') && e.result?.verdict === 'fail'))) failed = true;
  }
  const counted = whole && attempts > 0 && !byHand.length;

  const reviews = facts.reviews.filter(r => r.package === name && before(r)).sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  const each = which => {
    const once = new Map();
    for (const r of reviews) for (const f of r.findings.filter(which)) { const print = fingerprint.of('review', f.claim), key = `${f.path} ${print}`; if (!once.has(key)) once.set(key, { severity: f.severity, path: f.path, claim: f.claim, fingerprint: print, commit: r.commit }); }
    return [...once.values()];
  };
  // What a security pass could not settle is not confirmed, but it stops the change like a confirmed finding. So it is a failure and no finding.
  const findings = each(f => f.status === 'confirmed'), failure = (level, what, print, commit, more) => ({ class: level, what, fingerprint: print, commit, ...more });
  // What a later package with the same failure can learn (R12-06): when it happened, which commit no longer had it, and the cause that a diagnose session proved.
  const passedAfter = (after, good) => entries.find(e => e.phase === 'result' && Date.parse(e.at) > Date.parse(after) && good(e))?.commit, learned = (at, print, good) => { const repaired = passedAfter(at, good), cause = causeOf(entries, print); return { at, ...(repaired && { repaired }), ...(cause && { cause }) }; };
  const checkPassed = e => checked.includes(e) && e.exitCode === EXIT.done, reviewPassed = e => e.key.startsWith('review@') && e.result?.verdict === 'pass';
  const firstSeen = f => reviews.find(r => r.findings.some(x => x.path === f.path && x.claim === f.claim)).at;
  const failures = [
    ...sessions.filter(s => s.outcome === 'limit' || (['stopped', 'failed', 'unavailable', 'cut_off'].includes(s.outcome) && s.commit !== undefined && !s.byPerson && !s.never)).map(s => failure(classOf(s).failure?.class ?? 'F2', 'session', fingerprint.of('session', s.reason ?? s.outcome), s.commit)),
    ...[...new Map(proofs.filter(r => r.result === 'failed').map(r => [`${r.commit} ${r.check}`, r])).values()].sort((a, b) => checked.findIndex(e => e.commit === a.commit) - checked.findIndex(e => e.commit === b.commit) || (a.check < b.check ? -1 : 1)).map(r => failure('F3', r.check, known(r.fingerprint), r.commit, learned(checked.find(e => e.commit === r.commit && e.exitCode === EXIT.problems)?.at ?? last.at, `${r.check}:${r.fingerprint}`, checkPassed))),
    ...each(counts).map(f => failure('F3', 'review', f.fingerprint, f.commit, learned(firstSeen(f), `${f.path}:${f.fingerprint}`, reviewPassed))),
  ];
  const tokens = whole && sessions.length && sessions.every(s => s.tokens !== UNKNOWN) ? Object.fromEntries(TOKENS.map(t => [t, sum(sessions.map(s => s.tokens[t]))])) : UNKNOWN;
  const changed = facts.observed;
  return {
    schemaVersion: 1, id: `o-${name}`, at: changed.length ? [last.at, ...changed.map(c => c.at)].sort((a, b) => Date.parse(a) - Date.parse(b)).at(-1) : last.at, project, package: name, commit: last.commit, class: known(last.class),
    decision: last.decision, feedback: changed.length ? 'observed' : 'explicit',
    decisions: facts.decisions.map(d => ({ at: d.at, commit: d.commit, decision: d.decision, ...(d.decision === 'accept' ? { reason: null, words: d.reason?.trim() || null } : reasonOf(d)) })),
    attempts: counted ? attempts : UNKNOWN, repairs: counted ? repairs : UNKNOWN, failures: whole ? failures : UNKNOWN, findings: reviews.length ? findings : UNKNOWN,
    refused: whole ? sum(sessions.map(s => s.refused)) : UNKNOWN, tokens, sessions: whole ? sessions.map(({ reason, byPerson, outside, never, commit, ...s }) => s) : UNKNOWN, observed: changed,
  };
}

// Every decided package, and every finished one that still waits. Only reads. { outcomes, waiting: [{ package, commit, feedback }] }
async function all(at) {
  const { project } = at.profile, state = await rebuild(at);
  // What the owner answered about a commit that nobody could explain. The last answer about it counts.
  const answers = new Map(state.journals.flatMap(j => j.entries).filter(e => e.action === 'answer' && e.result?.kind === 'unexplained_commit' && e.commit).sort((a, b) => Date.parse(a.at) - Date.parse(b.at)).map(e => [e.commit, e]));
  const adopted = new Map([...answers].filter(([, e]) => e.result.answer === 'adopt' && e.package).map(([commit, e]) => [commit, e.package]));
  const own = new Set([...state.packages].flatMap(([name, p]) => [...p.commits].filter(c => adopted.get(c) !== name)));
  const given = state.given.filter(d => d.package && ANSWERS.includes(d.decision)).map(d => ({ ...d, at: new Date(d.at).toISOString() })), names = [...new Set(given.map(d => d.package))].sort();
  const reviews = records.files('reviews', project).map(f => schemaCheck.parse('review', records.unchanged(f, fs.readFileSync(f, 'utf8')), f));
  const [proofs, changed] = names.length ? await Promise.all([evidence.readAll(project), observed.changes(at, given, state.arrived, { own: c => own.has(c), adopted, settings: lastKnown(state.journals) })]) : [[], new Map()];
  return {
    outcomes: names.map(name => work(project, name, { decisions: given.filter(d => d.package === name), journals: state.journals, evidence: proofs, reviews, observed: changed.get(name) ?? [] })),
    // No answer is neither approval nor a lesson, so nothing is stored about it.
    waiting: [...state.packages].filter(([, p]) => p.known === 'verified' && p.at.ref !== at.target.branch && !given.some(d => d.commit === p.at.commit)).map(([name, p]) => ({ package: name, commit: p.at.commit, feedback: 'none' })),
  };
}

// Works everything out and adds a line for each outcome that is new or another one than before. { outcomes, waiting, added, file }
async function settle(at) {
  const { project } = at.profile, now = await all(at), file = fileOf(project);
  const added = await withLock(`_outcomes_${project}`, () => {
    const there = read(project), fresh = now.outcomes.filter(o => !isDeepStrictEqual(there.get(o.id), JSON.parse(JSON.stringify(o)))), lines = fresh.map(o => JSON.stringify(o));
    lines.forEach(l => schemaCheck.parse('outcome', l, 'outcome'));
    if (!lines.length) return [];
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const to = fs.openSync(file, 'a');
    try { fs.writeFileSync(to, `${lines.join('\n')}\n`); fs.fsyncSync(to); } finally { fs.closeSync(to); }
    return fresh.map(o => o.package);
  });
  return { ...now, added, file };
}

const number = (n, one) => n === UNKNOWN ? `${one}s unknown` : `${n} ${one}${n === 1 ? '' : 's'}`;
function textOf({ outcomes, waiting }) {
  return [
    ...outcomes.map(o => `${o.package.padEnd(12)} ${o.decision}${o.decisions.at(-1).reason ? ` (${o.decisions.at(-1).reason})` : ''}: ${number(o.attempts, 'attempt')}, ${number(o.repairs, 'repair')}, ${number(o.findings === UNKNOWN ? UNKNOWN : o.findings.length, 'finding')}, ${o.tokens === UNKNOWN ? 'tokens unknown' : `${o.tokens.input + o.tokens.output + o.tokens.cacheWrite} new tokens`}`
      + o.observed.map(c => `\n${' '.repeat(13)}changed after your yes: ${c.files.map(f => f.path).join(', ')} (${c.from ? `git diff ${c.from.slice(0, 12)} ${c.commit.slice(0, 12)}` : `git show --remerge-diff ${c.commit.slice(0, 12)}`})`).join('')),
    ...waiting.map(w => `${w.package.padEnd(12)} waits for your decision`),
  ].join('\n') || 'Nothing was decided yet, and nothing waits';
}

module.exports = { UNKNOWN, read, settle, textOf };
