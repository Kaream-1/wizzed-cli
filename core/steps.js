'use strict';
// What wz did under a signed commission (Spec 03, section 3.13; R3-63): one record for each step, only ever added. It is no decision: the owner's
// signature allows it, and the record names that. Only the wz that runs by itself writes here, never a session.
const fs = require('fs'), path = require('path');
const { randomBytes } = require('crypto');
const { EXIT, WzError } = require('./envelope.js');
const { UNNAMED, caller } = require('./claim.js');
const { home } = require('./config.js');
const { createFile, readFiles } = require('./files.js');
const { sha256, unchanged } = require('./records.js');
const schemaCheck = require('./schema-check.js');

const place = project => home('records', 'steps', project);
const parse = (text, label) => schemaCheck.parse('step', text, label, s => [
  ...(Number.isNaN(Date.parse(s.at)) ? [{ path: 'at', message: `"${s.at}" is not a time` }] : []),
  ...(s.kind !== 'plan' && s.details.objective === undefined ? [{ path: 'details.objective', message: 'is missing: a step about a contract or a milestone names its objective' }] : []),
]);

// A session knows these variables from the wz that started it. Only that wz itself may go on here.
function controllerOnly(what, hint = null) {
  const who = caller(process.env);
  if (who.session !== UNNAMED && who.process !== process.pid) throw new WzError(EXIT.refused, 'NOT_THE_CONTROLLER', `Session ${who.session} cannot ${what}`, hint);
}

// The steps of a project on this device, the oldest first. A record that was changed is an error and is never left out.
async function all(project) {
  let names;
  try { names = fs.readdirSync(place(project)); } catch (e) { if (e.code === 'ENOENT') return []; throw e; }
  const files = names.filter(n => n.endsWith('.json')).sort().map(n => path.join(place(project), n));
  return (await readFiles(files)).map((data, i) => parse(unchanged(files[i], data.toString('utf8')), files[i])).sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
}

// `step`: { kind, project, allowedBy, signature, commit, details }, and the class of a milestone. The kind is "contract", "plan" or "milestone".
function write(step) {
  controllerOnly('record a step under a commission');
  // The order of the steps decides which contract gives way, so no two of them have the same time.
  let last = 0;
  try { last = Math.max(0, ...fs.readdirSync(place(step.project)).map(n => Date.parse(n.slice(0, 24).replace(/T(\d\d)-(\d\d)-/, 'T$1:$2:')) || 0)); } catch (e) { if (e.code !== 'ENOENT') throw e; }
  const at = new Date(Math.max(Date.now(), last + 1)).toISOString(), record = { schemaVersion: 1, ...step, at }, text = JSON.stringify(record);
  const file = path.join(place(step.project), `${at.replaceAll(':', '-')}-${step.kind}-${step.commit.slice(0, 12)}-${randomBytes(4).toString('hex')}-${sha256(text).slice(0, 16)}.json`);
  parse(text, 'step');
  createFile(file, text);
  return { record, file };
}

module.exports = { controllerOnly, all, write };
