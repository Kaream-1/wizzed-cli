'use strict';
// The running service against its description (R6-29): an engine asks each operation many times, with right and with wrong data, and
// compares status, headers and body of every answer with what the description promises.
const fs = require('fs'), os = require('os'), path = require('path');
const { engine } = require('../common/engine.js');
const product = require('../common/product.js');
const { whole } = require('./whole.js');

const CHECKS = ['not_a_server_error', 'status_code_conformance', 'content_type_conformance', 'response_headers_conformance', 'response_schema_conformance'];
// The same requests each time, so that a repaired fault is seen to be gone. No redirect is followed: it could lead to another computer.
const FIXED = ['--checks', CHECKS.join(), '--phases', 'examples,coverage,fuzzing', '--max-examples', '50', '--seed', '1', '--max-redirects', '0', '--no-color'];
const LIMIT = 840_000, MOST = 3;

const lines = text => text.split('\n').filter(Boolean).map(l => JSON.parse(l));

// Every different failure once: { operation, title, detail }
function failures(events) {
  const found = new Map();
  for (const { ScenarioFinished: done } of events) for (const { failure_info: info } of Object.values(done?.recorder?.checks ?? {}).flat()) {
    if (!info) continue;
    const { operation, title, message } = info.failure, [first, ...more] = (message ?? '').split('\n').map(l => l.trim()).filter(Boolean), at = more.find(l => l.startsWith('Schema at '))?.replace(/:$/, '');
    const f = { operation: operation ?? done.recorder.label, title, detail: [first, at].filter(Boolean).join('. ') };
    found.set(JSON.stringify([f.operation, title, at ?? first]), f);
  }
  return [...found.values()];
}

// { faults, notes, last }. What was not really compared must not look like a pass.
function judge(report, events) {
  const { operations, errors, failures: counted, complete, valid_rates: rates } = report;
  if (errors.length) throw new Error(`the comparison could not ask everything: ${errors.slice(0, MOST).map(e => [e.operation, e.title, e.message].filter(Boolean).join(': ')).join('; ')}`);
  if (!complete || !operations) throw new Error(`the comparison stopped early (${report.stop_reason})`);
  const { total, tested } = operations;
  if (!total) throw new Error('the description names no operation');
  if (tested < total) throw new Error(`only ${tested} of ${total} operations were asked`);
  const by = Map.groupBy(failures(events), f => f.operation);
  if (counted.length && !by.size) throw new Error(`the engine reports ${counted.map(c => c.title).join(', ')} without a detail`);
  const faults = [...by].flatMap(([operation, list]) => [...list.slice(0, MOST).map(f => `${operation}: ${f.title}${f.detail ? `: ${f.detail}` : ''}`), ...list.length > MOST ? [`${operation}: ${list.length - MOST} more`] : []]);
  // An operation that refused every request, for example for want of a sign-in, does not stand among the rates at all.
  const accepted = o => Object.values(rates?.[o] ?? {}).some(p => p.accepted > 0), names = new Set(events.map(e => e.ScenarioFinished?.recorder?.label).filter(Boolean)), refused = [...names].filter(o => !accepted(o) && !by.has(o));
  if (!faults.length && refused.length === names.size) throw new Error('the service accepted no request at all, so no good answer was compared. Does it need data or a sign-in?');
  return { faults, notes: refused.map(o => `${o}: no request was accepted, so its good answer was not compared`), last: `${tested} ${tested === 1 ? 'operation was' : 'operations were'} asked with ${report.test_cases.generated} requests` };
}

async function tried(folder, { description, service }) {
  if (!service) throw new Error('api.json does not say how the service starts');
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'wz-api-')), at = name => path.join(temp, name);
  try {
    // Everything lies in a folder of its own: the engine would read settings, and even program code, from the folder where it runs.
    const file = at(`description${path.extname(description)}`);
    fs.writeFileSync(file, whole(fs.readFileSync(path.join(folder, description), 'utf8'), description)); fs.writeFileSync(at('own.toml'), '');
    const running = await product.run(service, folder, '/');
    try {
      // 2 means that nothing could be asked; the report says why.
      await engine('api-service', ['--config-file', at('own.toml'), 'run', file, '--origin', running.address, ...FIXED, '--report', 'json,ndjson', '--report-json-path', at('out.json'), '--report-ndjson-path', at('out.ndjson')], { cwd: temp, accept: [0, 1, 2], limit: LIMIT });
    } finally { running.close(); }
    if (!fs.existsSync(at('out.json'))) throw new Error('the engine left no report');
    return judge(JSON.parse(fs.readFileSync(at('out.json'), 'utf8')), lines(fs.readFileSync(at('out.ndjson'), 'utf8')));
  } finally { fs.rmSync(temp, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); }
}

module.exports = { tried, judge };
