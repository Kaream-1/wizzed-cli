'use strict';
// R4-66: one command names the errors in changed files, another option the definition and the users of a name, each with file and line. Without the
// engine, or if it is too slow or fails, the answer is "not_run" with a reason and a line in the journal, never an empty list.
const { describe, test } = require('node:test'), assert = require('assert');
const fs = require('fs'), path = require('path');
const { claimed, SESSION } = require('./claimed-project.js');
const engines = require('../core/engines.js');
const { real } = require('./real-engines.js');
const cases = require('../engines/cases/places.js');
const { cli, environment, tempFolder } = require('./helpers.js');
const { execFile, spawnSync } = require('child_process');

const FILES = {
  'src/store.ts': 'export const save = 1;\n', 'src/a.ts': "import { save } from './store';\nexport const a = save;\n", 'src/b.js': "const { save } = require('./store');\n",
  'src/c.ts': 'export const c = "save";\n', 'src/d.ts': 'export const d = 1;\n  const save = 2;\n', 'src/e.ts': 'export const twice = 1;\n', 'src/f.ts': 'export const twice = 2;\n', 'src/x.py': 'save = 1\n',
};
async function project(t, files = {}, { installed = true, seconds = 60 } = {}) {
  const p = await claimed(t, [], { files: { ...FILES, ...files } }), place = path.join(p.home, '.wizzed', 'engines', 'places', '1');
  let sum = '0'.repeat(64);
  if (installed) { fs.mkdirSync(place, { recursive: true }); fs.copyFileSync(path.join(__dirname, 'places-server.js'), path.join(place, 'server.js')); sum = await engines.sumOf(place); }
  const real = engines.list(), { onlyFor, env: _, ...like } = real.engines.find(e => e.id === 'design-file'), one = Object.keys(like.sums), all = x => Object.fromEntries(one.map(s => [s, x]));
  const entry = { ...like, id: 'places', name: 'TypeScript', version: '1', start: all(['{runtime}', '{release}/engines/ask-server.js', process.execPath, '{engine}/server.js', '--']), sums: all(sum) };
  const list = JSON.stringify({ ...real, engines: [...real.engines.filter(e => e.id !== 'places'), entry] });
  const env = { TEST_ENGINES: list, TEST_SECONDS: String(seconds), NODE_OPTIONS: `--require ${JSON.stringify(path.join(__dirname, 'places-limit.js'))} --require ${JSON.stringify(path.join(__dirname, 'fake-engines.js'))}` };
  return { ...p, env, check: (...words) => p.wz(['check', ...words], { ...SESSION, ...env }) };
}
const notes = p => { const at = path.join(p.home, '.wizzed', 'state', 'journal'); return (fs.existsSync(at) ? fs.readdirSync(at, { recursive: true }) : []).filter(f => f.endsWith('.jsonl')).flatMap(f => fs.readFileSync(path.join(at, f), 'utf8').trim().split('\n').map(l => JSON.parse(l))).filter(e => e.action === 'places'); };

describe('T4-66', { concurrency: 3 }, () => {
  test('T4-66 the errors of changed files are named with file and line, hints are not, and what nobody reads is said', async t => {
    const p = await project(t, { 'src/bad.ts': 'fine\nBAD\nHINT\n', 'src/warn.js': 'WARN\n' }), r = await p.check('--errors');
    assert.equal(r.exitCode, 1, JSON.stringify(r.errors));
    assert.deepEqual(r.data.errors, [{ file: 'src/bad.ts', line: 2, message: 'BAD here (TS7)' }, { file: 'src/warn.js', line: 1, message: 'WARN here (TS7)' }]);
    assert.deepEqual([r.data.status, r.data.reason, r.warnings.map(w => w.code)], ['ok', null, ['PLACES_UNREAD']]);
    assert.match(r.data.notSeen.join(), /other files/);
    const named = await p.check('--errors', 'src/a.ts');
    assert.deepEqual([named.exitCode, named.data.errors, named.data.files], [0, [], ['src/a.ts']]);
    assert.deepEqual([p.allRecords(), notes(p)], [[], []], 'it is no evidence, and an answer needs no note');
    // Such a server likes to fetch libraries: it gets no way to a program that could.
    assert.deepEqual([...new Set(fs.readFileSync(path.join(p.home, '.wizzed', 'state', 'engines', 'places', 'path'), 'utf8').match(/\[.*?\]/g))], ['[]']);
  });

  test('T4-66 definition and users of a name, also those that the server leaves out, but not one through a string', async t => {
    const p = await project(t), r = await p.check('--where', 'save');
    assert.equal(r.exitCode, 0, JSON.stringify(r.errors));
    assert.deepEqual([r.data.definition, r.data.users], [{ file: 'src/store.ts', line: 1 }, [{ file: 'src/a.ts', line: 1 }, { file: 'src/a.ts', line: 2 }, { file: 'src/b.js', line: 1 }]]);
    assert.match(r.data.notSeen.join(), /string/);
    assert.match(r.warnings[0].message, /src\/d\.ts:2/, 'another thing of that name is told');
    const from = await p.check('--where', 'save', '--file', 'src/a.ts');
    assert.deepEqual(from.data.definition, { file: 'src/store.ts', line: 1 }, 'a file that only uses it leads to it');
    const several = await p.check('--where', 'twice');
    assert.deepEqual([several.exitCode, several.errors[0].code], [2, 'WRONG_USE']);
    assert.match(several.errors[0].message, /src\/e\.ts:1, src\/f\.ts:1/);
    assert.deepEqual((await p.check('--where', 'twice', '--file', 'src/f.ts')).data.definition, { file: 'src/f.ts', line: 1 });
    await Promise.all([['--where', 'nothing'], ['--where', 'a.b'], ['--where', 'save', '--file', 'no.ts'], ['--file', 'src/a.ts'], ['--errors', '--final'], ['--errors', 'no.ts']].map(async words => {
      const w = await p.check(...words);
      assert.deepEqual([w.exitCode, w.errors[0]?.code], [2, 'WRONG_USE'], `${words.join(' ')}: ${JSON.stringify(w.errors)}`);
    }));
  });

  test('T4-66 no engine, one that ends, babbles or refuses, and another language: not_run with a reason and a note', async t => {
    const none = await project(t, {}, { installed: false }), missing = await none.check('--errors');
    const said = r => [r.exitCode, r.data.status, r.data.reason, r.data.errors ?? null, r.data.users ?? null, r.errors[0].code];
    assert.deepEqual(said(missing), [4, 'not_run', 'missing_need: places', null, null, 'PLACES_NOT_RUN']);
    assert.deepEqual(notes(none).map(n => [n.key, n.phase, n.package, n.result.reason]), [['errors', 'note', 'p-1', 'missing_need: places']]);
    const p = await project(t);
    for (const [mode, says] of [['ends', /ended by itself with 3/], ['babbles', /usual form/], ['refuses', /not today/]]) {
      p.write({ mode });
      await Promise.all([['--errors', 'src/a.ts'], ['--where', 'save']].map(async words => {
        const r = await p.check(...words);
        assert.deepEqual(said(r), [4, 'not_run', 'blocked_by_earlier_failure', null, null, 'PLACES_NOT_RUN'], `${mode} ${words[0]}`);
        assert.match(r.errors[0].message, says);
      }));
    }
    const other = await p.check('--errors', 'src/x.py');
    assert.deepEqual([other.exitCode, other.data.reason], [4, 'missing_need: a reader for src/x.py']);
  });

  test('T4-66 an engine that hangs is stopped at the time limit', async t => {
    const p = await project(t, { mode: 'hangs' }, { seconds: 4 }), r = await p.check('--errors', 'src/a.ts');
    assert.deepEqual([r.exitCode, r.data.status, r.data.reason, r.data.errors], [4, 'not_run', 'timeout', null]);
  });

  test('T4-66 a project under another name of its folder loses no user', t => {
    const folder = tempFolder(t), link = path.join(tempFolder(t), 'link'), asked = path.join(folder, 'question.json');
    for (const [name, text] of Object.entries(FILES)) { fs.mkdirSync(path.dirname(path.join(folder, name)), { recursive: true }); fs.writeFileSync(path.join(folder, name), text); }
    fs.symlinkSync(fs.realpathSync.native(folder), link, 'junction');
    fs.writeFileSync(asked, JSON.stringify({ files: { 'src/store.ts': 'x', 'src/a.ts': 'x' }, name: 'save', file: null }));
    const r = spawnSync(process.execPath, [path.join(__dirname, '..', 'engines', 'ask-server.js'), process.execPath, path.join(__dirname, 'places-server.js'), '--', asked], { cwd: link, env: environment(folder), encoding: 'utf8', windowsHide: true });
    assert.deepEqual(JSON.parse(r.stdout || r.stderr).users, [{ file: 'src/a.ts', line: 1 }, { file: 'src/a.ts', line: 2 }]);
  });

  test('T4-66 after an edit the session is told the errors of that file, and nothing else', async t => {
    const p = await project(t, { 'src/bad.ts': 'fine\nBAD\nHINT\n' });
    const after = async (file, more = {}) => {
      const event = { hook_event_name: 'PostToolUse', tool_name: 'Edit', tool_input: { file_path: path.join(p.cwd, file) }, cwd: p.cwd, session_id: 's' };
      // Any end but 0 rejects.
      const stdout = await new Promise((ok, no) => execFile(process.execPath, [cli, 'early', 'claude'], { cwd: p.cwd, env: environment(p.home, { ...p.env, ...more }), windowsHide: true }, (e, out, err) => e || err ? no(e ?? new Error(err)) : ok(out)).stdin.end(JSON.stringify(event)));
      return stdout.trim() ? JSON.parse(stdout).hookSpecificOutput : null;
    };
    const { hookEventName, additionalContext: text } = await after('src/bad.ts');
    assert.equal(hookEventName, 'PostToolUse');
    assert.match(text, /^- src\/bad\.ts:2 {2}BAD here \(TS7\)$/m); assert.match(text, /Other files were not looked at/); assert.doesNotMatch(text, /HINT/);
    const id = '12345678-1234-1234-1234-123456789abc'; fs.mkdirSync(path.join(p.home, '.wizzed', 'state', 'sessions', id), { recursive: true });
    assert.deepEqual(await Promise.all([after('src/a.ts'), after('src/x.py'), after('gone.ts'), after('src/bad.ts', { WZ_SESSION: id })]), [null, null, null, null], 'no error, no reader, no file, a session of wz');
    assert.deepEqual(notes(p), []);
    // Edited again before the answer: that one is about a text that is gone, and the newer edit has a call of its own.
    p.write({ mode: 'slow' });
    const late = after('src/bad.ts'), asked = path.join(p.cwd, 'asked');
    while (!fs.existsSync(asked)) await new Promise(r => setTimeout(r, 50));
    p.write({ 'src/bad.ts': 'BAD\n' });
    assert.match((await after('src/bad.ts')).additionalContext, /bad\.ts:1 /); assert.equal(await late, null);
    p.write({ mode: 'ends' });
    assert.equal(await after('src/bad.ts'), null, 'a server that fails stops nobody');
    assert.deepEqual(notes(p).map(n => [n.key, n.result.reason]), [['errors', 'blocked_by_earlier_failure']]);
  });

  const there = engines.list().engines.some(e => e.id === 'places');
  test('T4-66 the real engine finds each planted error and each true user through wz', { skip: real.skip || (!there && 'the release does not have the engine yet') }, async t => {
    const p = await claimed(t, [], { files: { ...cases.FILES, ...Object.fromEntries(Object.values(cases.ERRORS)) } }), check = (...words) => p.wz(['check', ...words]);
    real.install(p.home, 'places');
    const [errors, where] = await Promise.all([check('--errors', ...Object.values(cases.ERRORS).map(([file]) => file), 'src/page.ts', 'src/old.js'), check('--where', 'save', '--file', 'src/store.ts')]);
    assert.equal(errors.exitCode, 1, JSON.stringify(errors.errors)); assert.equal(where.exitCode, 0, JSON.stringify(where.errors));
    for (const [name, [file, , line]] of Object.entries(cases.ERRORS)) assert.ok(errors.data.errors.some(e => e.file === file && e.line === line), name);
    assert.deepEqual(errors.data.errors.filter(e => e.file in cases.FILES), []);
    assert.deepEqual([where.data.definition, where.data.users.map(u => `${u.file}:${u.line}`)], [{ file: 'src/store.ts', line: 1 }, cases.USERS]);
  });
});
