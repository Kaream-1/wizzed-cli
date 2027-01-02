'use strict';
// What a project needs to have on a device. A need is present only if its probe ran, ended with 0 and gave the right answer (R1-07).
const fs = require('fs'), os = require('os'), path = require('path');
const engines = require('./engines.js');
const { WzError } = require('./envelope.js');

const LIMIT_SECONDS = 60;

// { name, present, reason, message }. reason is one of section 5.6, or null if the need is present. `answered`: the program is there, but its
// answer is another one.
async function probe(name, need, { cwd, control, env, signal }) {
  const absent = message => ({ name, present: false, reason: need.absent ?? 'missing_need', message: `${name}: ${message}` });
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'wz-probe-')), log = path.join(folder, 'output');
  try {
    const { words, env: own } = await (control.engines ?? engines).command(need.probe, env ?? process.env);
    const r = await control.run(words, { cwd, env: own, log, signal, seconds: LIMIT_SECONDS });
    if (r.ended === 'stopped') return { name, present: false, reason: 'stopped_by_person', message: `${name}: stopped` };
    if (r.ended === 'timeout') return absent(`"${need.probe.join(' ')}" gave no answer within ${LIMIT_SECONDS} seconds`);
    const output = fs.readFileSync(log, 'utf8');
    if (r.exitCode !== 0) return absent(`"${need.probe.join(' ')}" ended with ${r.exitCode}`);
    // Each line counts by itself, so that ^ and $ work although the output ends with a line break.
    if (!new RegExp(need.match, 'm').test(output)) return { ...absent(`the answer ${JSON.stringify(output.trim().slice(0, 100))} does not match ${need.match}`), answered: true };
    return { name, present: true, reason: null, message: `${name}: present` };
  } catch (e) {
    if (e instanceof WzError) return absent(e.message);
    throw e;
  } finally { fs.rmSync(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 }); }
}

module.exports = { probe };
