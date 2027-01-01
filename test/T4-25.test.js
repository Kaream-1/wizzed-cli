'use strict';
// R4-25: the isolated place is built from a file of the project, as it is on the target branch. It names its base by checksum and is protected.
const test = require('node:test'), assert = require('assert');
const fs = require('fs'), path = require('path');
const { fakeAgent } = require('./fake-agent.js');
const { fakeIsolation } = require('./fake-isolation.js');
const { git, tempFolder } = require('./helpers.js');
const { read, of, protectedPaths } = require('../core/workplace.js');
const { classify } = require('../core/class.js');
const isolation = require('../core/isolation.js');
const adapters = require('../core/adapters.js');

const SUM = `@sha256:${'a'.repeat(64)}`, BASE = `FROM example/base:1${SUM} AS tools\n`;
const TEXT = `# The tools\n${BASE}COPY --chown=me place/tools.txt /tools.txt\nRUN install \\\n  --exact tool=1.2.3\nFROM tools\nCOPY --from=tools /a /b\n`;

test('T4-25 what the file cannot say safely is refused', () => {
  assert.deepEqual(read(TEXT), { bases: [`example/base:1${SUM}`], sources: ['place/tools.txt', 'place/tools.txt/**'], faults: [] });
  for (const [text, fault] of [['FROM example/base:1', /not named by checksum/], ['RUN x', /names no base image/], [`${BASE}COPY --from=other:1 /a /b`, /copies from the image "other:1"/], [`${BASE}ADD https://example.com/a.tar /a`, /without a checksum/],
    [`${BASE}COPY . /all`, /the whole project/], [`${BASE}COPY ../beside /x`, /cannot be said/], [`${BASE}COPY $PLACE /x`, /cannot be said/], [`${BASE}RUN --mount=type=secret,id=a x`, /a secret or a key/], ['FROM \\\nexample/base', /not named by checksum/]]) assert.match(read(text).faults.join(), fault, text);
  for (const text of [`${BASE}ADD --checksum=sha256:${'b'.repeat(64)} https://example.com/a.tar /a`, `${BASE}COPY <<END /x\nFROM nothing\nEND\n`, `${BASE}COPY ["a b.txt", "/x"]`]) assert.deepEqual(read(text).faults, [], text);
});

function project(t) {
  const root = tempFolder(t), write = (f, text) => { fs.mkdirSync(path.dirname(path.join(root, f)), { recursive: true }); fs.writeFileSync(path.join(root, f), text); };
  git(root, 'init', '-q', '-b', 'main'); write('place/file', TEXT); write('place/tools.txt', 'tool 1.2.3\n'); write('place/other.txt', 'not named\n'); git(root, 'add', '-A'); git(root, 'commit', '-qm', 'A');
  return { root, write, found: () => ({ profile: { project: 'example-tool', workplace: 'place/file', needs: {} }, target: { branch: 'main', commit: git(root, 'rev-parse', 'main') } }) };
}

test('T4-25 the file counts as it is on the target branch, and it and what it builds from are protected', async t => {
  const { root, write, found } = project(t), first = await of(root, found());
  assert.deepEqual([first.file, first.files.map(f => f.path)], ['place/file', ['place/file', 'place/tools.txt']]);
  git(root, 'checkout', '-qb', 'work'); write('place/file', 'FROM evil\n'); git(root, 'commit', '-qam', 'B');
  assert.equal((await of(root, found())).sha256, first.sha256, 'a branch changes nothing');
  const paths = await protectedPaths(root, found()), profile = { ci: { paths: [] }, classes: { careful: [], protected: [] }, factPaths: {}, facts: {}, components: [], documents: [], workplace: 'place/file', workplacePaths: paths };
  for (const [file, name] of [['place/file', 'protected'], ['place/tools.txt', 'protected']]) assert.equal(classify(profile, [file]).class, name, file);
  assert.notEqual(classify(profile, ['place/other.txt']).class, 'protected');
  git(root, 'checkout', '-q', 'main'); git(root, 'merge', '-q', 'work');
  await assert.rejects(of(root, found()), { exitCode: 3, code: 'WORKPLACE_NOT_BUILT' });
  git(root, 'rm', '-q', 'place/file'); git(root, 'commit', '-qm', 'C');
  await assert.rejects(of(root, found()), { exitCode: 3, message: 'The workplace file place/file is not on main' });
});

test('T4-25 it is built once from its own files only, and its tools are asked for their versions', async t => {
  const agent = fakeAgent(t), wall = fakeIsolation(t, agent), { root, found } = project(t), adapter = adapters.list()[0], open = () => isolation.open({ adapter, purpose: 'check', root, found: found() });
  const first = await open(), tag = first.image; await first.end(); await (await open()).end();
  assert.match(tag, /^wz-workplace-example-tool:[0-9a-f]{20}$/);
  assert.deepEqual([wall.built, wall.made.map(m => m.image)], [[{ tag, file: 'place/file', files: ['place/file', 'place/tools.txt'] }], [tag, tag]]);
  const inside = await open(), need = (match, ...probe) => ({ probe, match });
  const said = await isolation.tools(inside, { needs: { right: need('^tool 1\\.2', 'sh', '-c', 'echo tool 1.2.3'), old: need('^tool 2', 'sh', '-c', 'echo tool 1.2.3'), gone: need('x', 'sh', '-c', 'exit 7'), own: need('x', 'wz:impact') } });
  await inside.end();
  assert.deepEqual(said, [{ name: 'right', present: true, message: 'right: tool 1.2.3' }, { name: 'old', present: false, message: 'old: the answer "tool 1.2.3" does not match ^tool 2' }, { name: 'gone', present: false, message: 'gone: "sh -c exit 7" ended with 7' }]);
  wall.be({ version: '9.9.9' }); const newer = await open(); await newer.end();
  assert.notEqual(newer.image, tag, 'another version of the isolation brings another program of the agent, so it is built again');
  wall.images.clear(); wall.be({ builds: 'no such tool' });
  await assert.rejects(open(), { exitCode: 3, code: 'WORKPLACE_NOT_BUILT', message: 'The workplace from place/file could not be built: no such tool' });
});
