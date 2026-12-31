'use strict';
// Planted cases for the engine that compares a running service with its description (R6-29). One small service, started on a free port of
// this computer, answers rightly at /sound and wrongly in one way at each other address. The answer: every operation whose fault was found, and that nothing
// was said against the sound one. The service runs in a program of its own, because the engine is waited for.
const fs = require('fs'), http = require('http'), path = require('path');
const { spawn } = require('child_process');

const BOOK = { type: 'object', required: ['id', 'title'], properties: { id: { type: 'integer' }, title: { type: 'string' } } };
const get = { get: { responses: { 200: { description: 'A book', headers: { 'x-count': { required: true, schema: { type: 'integer' } } }, content: { 'application/json': { schema: BOOK } } } } } };
const GOOD = [200, 'application/json', { id: 1, title: 'One' }, { 'x-count': '1' }];
const ANSWERS = {
  '/sound': ['nothing against a sound operation', GOOD],
  '/type': ['a field has another type', [200, 'application/json', { id: '1', title: 'One' }, { 'x-count': '1' }]],
  '/field': ['a demanded field is missing', [200, 'application/json', { id: 1 }, { 'x-count': '1' }]],
  '/status': ['a status that is not described', [202, 'application/json', { id: 1, title: 'One' }, { 'x-count': '1' }]],
  '/kind': ['another type of content', [200, 'text/plain', { id: 1, title: 'One' }, { 'x-count': '1' }]],
  '/header': ['a promised header is missing', [200, 'application/json', { id: 1, title: 'One' }, {}]],
  '/crash': ['an error of the service', [500, 'application/json', { problem: 'broken' }, {}]],
};
const API = { openapi: '3.0.3', info: { title: 'Shelf', version: '1' }, paths: Object.fromEntries(Object.keys(ANSWERS).map(p => [p, get])) };

function serve(portFile) {
  const server = http.createServer((request, response) => {
    const [status, type, body, headers] = ANSWERS[request.url.split('?')[0]]?.[1] ?? [404, 'application/json', {}, {}];
    response.writeHead(status, { 'content-type': type, ...headers }).end(JSON.stringify(body));
  }).listen(0, '127.0.0.1', () => { fs.writeFileSync(`${portFile}.new`, String(server.address().port)); fs.renameSync(`${portFile}.new`, portFile); });
}

const pause = ms => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

function find(run, folder) {
  const at = name => path.join(folder, name), portFile = at('port');
  fs.writeFileSync(at('api.json'), JSON.stringify(API)); fs.writeFileSync(at('own.toml'), '');
  const service = spawn(process.execPath, [__filename, portFile], { stdio: 'ignore', windowsHide: true });
  try {
    for (let i = 0; !fs.existsSync(portFile); i++) { if (i > 200) throw new Error('the small service did not start'); pause(50); }
    run(['--config-file', at('own.toml'), 'run', at('api.json'), '--origin', `http://127.0.0.1:${fs.readFileSync(portFile, 'utf8')}`, '--checks', 'not_a_server_error,status_code_conformance,content_type_conformance,response_headers_conformance,response_schema_conformance',
      '--phases', 'examples,coverage,fuzzing', '--max-examples', '10', '--seed', '1', '--max-redirects', '0', '--no-color', '--report', 'json', '--report-json-path', at('out.json')], { accept: [0, 1] });
  } finally { service.kill(); }
  const { failures, errors, complete } = JSON.parse(fs.readFileSync(at('out.json'), 'utf8')), wrong = new Set(failures.flatMap(f => f.operations));
  if (errors.length || !complete) return [];
  return Object.entries(ANSWERS).filter(([p]) => wrong.has(`GET ${p}`) === (p !== '/sound')).map(([, [name]]) => name);
}

module.exports = { find };
if (require.main === module) serve(process.argv[2]);
