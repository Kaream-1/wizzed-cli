'use strict';
// Why the holder of a package weakened something (R2-13). One way for every report that asks for a reason: the key of the report and a
// text, noted in the journal. The key belongs to what was weakened, so the reason stays when more commits follow, and ends with it.
const { EXIT, WzError } = require('./envelope.js');
const { caller } = require('./claim.js');
const journal = require('./journal.js');

const ACTION = 'reason', LEAST = 10;

// The reports with their reasons: [{ …report, reason: { text, by, at } or null }]. Only those given for these packages count, the last one wins.
async function answered(project, packages, reports) {
  if (!reports.length) return [];
  const given = new Map();
  const entries = (await journal.readAll(project)).flatMap(j => j.entries).filter(e => e.action === ACTION && packages.includes(e.package));
  for (const e of entries.sort((a, b) => a.at < b.at ? -1 : 1)) given.set(e.key, { text: e.result.reason, by: e.result.by, at: e.at });
  return reports.map(r => ({ ...r, reason: given.get(r.key) ?? null }));
}

const missing = reports => reports.filter(r => !r.reason).map(r => ({ code: 'REASON_MISSING', message: `${r.message} [${r.key}]`, hint: `Take it back, or say why: wz check --reason ${r.key} "<text>"` }));
const notes = (reports, code = 'TESTS_WEAKENED', ask = 'At the end it needs a reason') => reports.map(r => ({ code, message: r.message, hint: r.reason ? `Reason: ${r.reason.text}` : `${ask}: wz check --reason ${r.key} "<text>"` }));

async function give({ project, claim, commit }, report, key, text) {
  if (!report) throw new WzError(EXIT.wrongUse, 'UNKNOWN_KEY', `Nothing here has the key ${key}`, 'wz check, and after a final check wz check --status, list what needs a reason');
  if (text.trim().length < LEAST) throw new WzError(EXIT.wrongUse, 'WRONG_USE', 'The reason is too short to explain anything');
  const reason = { text: text.trim(), by: caller(process.env).agent };
  await journal.append({ project, claim }, { action: ACTION, key, phase: 'note', commit, exitCode: EXIT.done, result: { reason: reason.text, by: reason.by, kind: report.kind, file: report.file, message: report.message } });
  return { data: { ...report, reason }, text: `Noted for ${key}: ${reason.text}` };
}

module.exports = { answered, missing, notes, give };
