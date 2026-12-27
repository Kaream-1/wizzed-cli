'use strict';
// R1-31: links, anchors and marked examples are checked; only a fault that the change brings fails.
const { describe, test } = require('node:test'), assert = require('assert');
const { claimed, node } = require('./claimed-project.js');
const { put, repository } = require('./documented-project.js');
const { tempFolder } = require('./helpers.js');
const path = require('path');
const links = require('./link-cases.js'), planted = require('./example-cases.js');
const { deadLinks, follow } = require('../core/documents.js');
const examples = require('../core/examples.js');
const markdown = require('../core/markdown.js');
const { controller } = require('../core/process-tree.js');

const all = { documents: [{ kinds: ['use'], components: ['app'], paths: ['**/*.md'] }] };
const example = (text, more = '') => `<!-- wz:run${more} -->\n\`\`\`console\n${text}\n\`\`\`\n`;
const say = "console.log(process.argv[2]);\n";

test('T1-31 every planted link', async t => {
  const names = Object.keys(links.cases), r = repository(t);
  const commit = r.commit({ ...links.files, ...Object.fromEntries(names.map((n, i) => [`case${i}.md`, links.cases[n]])) });
  const { faults, outside } = await deadLinks(r.cwd, commit, { documents: [{ paths: ['case*.md', 'docs/**', 'README.md'], kinds: ['use'] }] });
  names.forEach((n, i) => assert.deepEqual(faults.filter(f => f.file === `case${i}.md`).map(f => f.what).sort(), [...links.dead[n] ?? []].sort(), n));
  assert.deepEqual(faults.filter(f => !f.file.startsWith('case')), []);
  assert.ok(outside >= 3);
  assert.match(faults.find(f => f.what === 'docs/A.md').message, /there is docs\/a\.md$/);
});

test('T1-31 addresses that leave the project or are none', () => {
  for (const a of ['https://example.invalid', 'mailto:a@example.invalid', '//example.invalid/x', '../x.md']) assert.deepEqual(follow('a.md', a), { outside: true }, a);
  assert.deepEqual(follow('docs/a.md', '../b.md#c'), { file: 'b.md', anchor: 'c' });
  for (const a of ['', '%zz.md']) assert.ok(follow('a.md', a).fault, a);
});

test('T1-31 every planted example', async t => {
  const root = tempFolder(t), control = await controller(), log = path.join(tempFolder(t), 'log');
  t.after(() => control.close());
  put(root, planted.files);
  for (const [name, [text, wanted, kind]] of Object.entries(planted.cases)) {
    let found = ['none', undefined];
    for (const e of examples.find(markdown.read('a.md', text)).examples) {
      const r = await examples.run(e, { root, env: process.env, control, log, seconds: 60 });
      found = r.notRun ? ['not_run', undefined] : r.fault ? ['wrong', r.kind] : ['right', undefined];
      if (found[0] !== 'right') break;
    }
    assert.deepEqual(found, [wanted, kind], name);
  }
});

test('T1-31 an example that does not end is stopped', async t => {
  const root = tempFolder(t), control = await controller();
  t.after(() => control.close());
  put(root, { 'wait.js': 'setTimeout(() => {}, 60000);' });
  const [e] = examples.find(markdown.read('a.md', example('$ node wait.js'))).examples;
  assert.equal((await examples.run(e, { root, env: process.env, control, log: path.join(root, 'log'), seconds: 1 })).kind, 'timeout');
});

// One after the other: on Windows a controller stops everything that comes out of its process, so also the programs of a test beside it.
describe('T1-31 compared with the time before the change', () => {
  test('T1-31 links', async t => {
    const r = repository(t), start = r.commit({ 'README.md': '# Start\n\n[old](gone.md) [a](docs/a.md#part)\n', 'docs/a.md': '# A\n\n## Part\n', 'code.txt': 'x' });
    const look = (base, commit) => r.links(all, base, commit);
    const other = r.commit({ 'code.txt': 'y' }), quiet = await look(start, other);
    assert.deepEqual([quiet.result, quiet.notes], ['passed', ['old: README.md:3: the link "gone.md" leads to gone.md, which is not there']]);

    const again = await look(other, r.commit({ 'README.md': '# Start\n\nNew line.\n\n[old](gone.md) [old](gone.md) [a](docs/a.md#part)\n' }));
    assert.deepEqual([again.result, again.message], ['failed', '1 fault by this change: README.md:5: the link "gone.md" leads to gone.md, which is not there'], 'the same fault once more is new, and its line does not matter');

    const before = r.commit({ 'README.md': '# Start\n\n[old](gone.md) [a](docs/a.md#part)\n' });
    const place = await look(before, r.commit({ 'docs/a.md': '# A\n\n## Other part\n' }));
    assert.match(place.message, /^1 fault by this change: README\.md:3: the link "docs\/a\.md#part" leads to the place "part", which is not in docs\/a\.md$/, 'the changed file is another one');

    const moved = await look(before, r.commit({ 'docs/a.md': null, 'docs/b.md': '# A\n\n## Part\n' }));
    assert.match(moved.message, /^1 fault .*README\.md:3: the link "docs\/a\.md#part" leads to docs\/a\.md, which is not there$/, 'renamed without the link');

    const from = r.commit({ 'README.md': null, 'START.md': '# Start\n\n[old](gone.md)\n' });
    const kept = await look(before, from);
    assert.deepEqual([kept.result, kept.notes.length], ['passed', 1], 'an old fault in a document that was moved is still old');
  });

  test('T1-31 examples', async t => {
    const r = repository(t), look = (base, commit) => r.run('wz.examples', all, base, commit);
    const start = r.commit({ 'say.js': say, 'README.md': `${example('$ node say.js a\nb')}\n${example('$ node say.js a\na')}\n\`\`\`\nnot marked\n\`\`\`\n`, 'code.txt': 'x' });
    const next = r.commit({ 'code.txt': 'y' }), quiet = await look(start, next);
    assert.deepEqual([quiet.result, quiet.notes], ['passed', ['old: README.md:1: "node say.js a" gives another output than the document says', 'not checked: 1 example without the mark']]);
    assert.deepEqual([quiet.at, quiet.left], [next, ''], 'the copy is again at the commit of the change');

    const broken = await look(next, r.commit({ 'say.js': "console.log('other');\n" }));
    assert.deepEqual([broken.result, broken.notes.filter(n => n.startsWith('old')).length], ['failed', 1], 'the code changed, not the document');
    assert.match(broken.message, /^1 fault by this change: README\.md:7: /);

    const absent = await look(next, r.commit({ 'say.js': say, 'more.md': example('$ no-such-program-of-wizzed') }));
    assert.deepEqual([absent.result, absent.reason], ['not_run', 'missing_need: no-such-program-of-wizzed']);

    const made = await look(next, r.commit({ 'more.md': example("$ node make.js"), 'make.js': "require('fs').mkdirSync('new/folder', { recursive: true }); require('fs').writeFileSync('new/folder/a.txt', 'x');\n" }));
    assert.deepEqual([made.result, made.left], ['passed', ''], 'what an example makes does not stay');
  });

  test('T1-31 the whole final check', async t => {
    const p = await claimed(t, [node('unit', '')], { change(q, at) {
      q.documents = all.documents;
      put(at, { 'README.md': `[old](gone.md) [out](https://example.invalid/)\n\n${example('$ node say.js a\na')}\n\`\`\`\nnot marked\n\`\`\`\n`, 'docs/guide/a.md': '# A\n', 'docs/guide/first.md': '[a](a.md)\n', 'say.js': say });
    } });
    const of = (r, id) => r.data.results.find(x => x.check === id);
    const quiet = await p.final();
    assert.deepEqual([quiet.exitCode, quiet.data.ready, quiet.data.notNamed], [0, true, ['entry points: the profile names no command that lists them']], JSON.stringify(quiet.errors));
    assert.deepEqual(of(quiet, 'wz.links').notes, ['old: README.md:1: the link "gone.md" leads to gone.md, which is not there', 'not checked: 1 address outside the project']);
    assert.deepEqual([of(quiet, 'wz.examples').message, of(quiet, 'wz.examples').notes], ['1 example gave what it says', ['not checked: 1 example without the mark']]);

    p.commit({ 'docs/guide/b.md': '# A\n', 'docs/guide/a.md': '# Now something else\n\n[self](#nowhere)\n', 'say.js': 'process.exit(3);\n' });
    const bad = await p.final();
    assert.deepEqual([bad.exitCode, bad.data.ready, p.codes(bad)], [1, false, ['CHECK_FAILED', 'CHECK_FAILED']]);
    assert.match(bad.errors[0].message, /^wz\.links: 1 fault by this change: docs\/guide\/a\.md:3: /);
    assert.match(bad.errors[1].message, /^wz\.examples: 1 fault by this change: README\.md:3: "node say\.js a" ended with 3, not with 0$/);
    const said = await p.status();
    assert.deepEqual([said.exitCode, said.data.checks.map(c => `${c.check} ${c.state}`)], [1, ['unit passed', 'wz.links failed', 'wz.examples failed']]);
    assert.ok(p.read().some(e => e.check === 'wz.links' && e.purpose === 'documented' && e.result === 'failed'), 'it leaves evidence like every check');
    assert.deepEqual((await p.wz(['check'])).data.later, ['wz.links', 'wz.examples'], 'while working they are only announced');
  });
});
