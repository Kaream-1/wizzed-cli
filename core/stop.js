'use strict';
// What stops a run from outside of it (Spec 02, section 4.2): a stop request of the owner (R4-11), and a severe error, which stops the whole
// project until the owner restarts it (F7).
const fs = require('fs');
const { EXIT, WzError } = require('./envelope.js');
const { home } = require('./config.js');
const { replaceFile } = require('./files.js');
const journal = require('./journal.js');

// Made by hand, the first stops every project and the second this one, until a person removes it. "wz run --stop" writes the second with the
// number of the run that it means, so it never holds up a later one.
const placesOf = project => [home('stop'), home('state', 'stop', project)];
const LOOK = { every: 500 };

const meant = file => { try { const { process: number } = JSON.parse(fs.readFileSync(file, 'utf8')); return Number.isInteger(number) ? number : null; } catch { return null; } };
const requested = project => placesOf(project).find(f => fs.existsSync(f) && [null, process.pid].includes(meant(f))) ?? null;
const refusal = file => new WzError(EXIT.refused, 'STOP_REQUESTED', `A stop was asked for: ${file} is there`, 'Remove the file, and runs start again');

// `number`: the process of the run. A file that a person made stays as it is, and stops that run too.
const ask = (project, number) => { const file = placesOf(project)[1]; if (!fs.existsSync(file) || meant(file) !== null) replaceFile(file, `${JSON.stringify({ process: number, at: new Date().toISOString() })}\n`); };
// This run has ended, so a request that means it has done its work.
const served = project => { const file = placesOf(project)[1]; if (meant(file) === process.pid) fs.rmSync(file, { force: true }); };

// While `work` runs, a stop file acts like Ctrl+C: the same listeners end the session or the check that runs.
async function obeying(project, work) {
  const look = setInterval(() => { if (requested(project)) process.emit('SIGINT'); }, LOOK.every);
  try { return await work(); } finally { clearInterval(look); }
}

// --- Severe errors. A line "severe" also lowers a level (core/levels.js). ---
const entries = async project => (await journal.readAll(project)).flatMap(j => j.entries).sort((a, b) => a.at < b.at ? -1 : 1);

// The severe errors that no restart has answered.
async function open(project) {
  let found = [];
  for (const e of await entries(project)) if (e.action === 'severe') found.push(e); else if (e.action === 'restart') found = [];
  return found;
}
const severe = async (where, { key, component, message, commit = null }) => journal.append(where, { action: 'severe', key, commit, phase: 'note', result: { component, message } });
const restart = project => journal.append({ project }, { action: 'restart', key: 'severe', phase: 'note' });
const stopped = found => new WzError(EXIT.refused, 'SEVERE_ERROR', `This project is stopped since ${found[0].at}: ${found.map(e => e.result.message).join('; ')}`, 'Look at what happened. Only the owner restarts: wz run --restart, at a terminal');

module.exports = { LOOK, placesOf, requested, refusal, ask, served, obeying, open, severe, restart, stopped };
