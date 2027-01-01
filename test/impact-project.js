'use strict';
// A project in which it is known who uses what (R2-40), and a small tool of the project itself that finds it by the lines with "from".
const { claimed } = require('./claimed-project.js');

const FILES = {
  'src/db.ts': 'export function load(id: string) { return id; }\n',
  'src/roles.ts': "import { load } from './db';\nexport function role(id: string) { return load(id); }\n",
  'src/page.ts': "import { role } from './roles';\nexport function page() { return role('1'); }\n",
  'src/site.ts': "import { page } from './page';\nexport function site() { return page(); }\n",
  'test/roles.test.ts': "import { role } from '../src/roles';\ntest('role', () => { role('1'); });\n",
  // The same name of a file and of a function in two places.
  'src/a/util.ts': 'export function open(x: string) { return x; }\n',
  'src/b/util.ts': 'export function open(x: number) { return x; }\n',
  'src/useA.ts': "import { open } from './a/util';\nexport const one = () => open('x');\n",
  'src/useB.ts': "import { open } from './b/util';\nexport const two = () => open(1);\n",
  // Used by nobody, except through a text, which no engine sees.
  'src/lonely.ts': 'export const lonely = 1;\n',
  'src/string.ts': "const name = './lon' + 'ely';\nexport const later = () => require(name);\n",
  'notes.xyz': 'no engine reads this\n',
};
const user = (file, steps, test = false) => ({ file, steps, test });
const KNOWN = {
  'src/db.ts': [user('src/roles.ts', 1), user('src/page.ts', 2), user('test/roles.test.ts', 2, true), user('src/site.ts', 3)],
  'src/a/util.ts': [user('src/useA.ts', 1)],
  'src/b/util.ts': [user('src/useB.ts', 1)],
  'src/lonely.ts': [],
};

// "update" writes what it sees into the data, "ask" reads only that. The file "mode" lets it fail in the ways a tool can fail.
const TOOL = `
const fs = require('fs'), path = require('path'), [, , step, ...files] = process.argv, data = path.join(process.env.WZ_IMPACT_DATA, 'uses.json');
const mode = fs.existsSync('mode') ? fs.readFileSync('mode', 'utf8') : '';
fs.appendFileSync(path.join(process.env.WZ_IMPACT_DATA, 'steps'), step + '\\n');
if (mode === step + ' fails') { console.error('broken'); process.exit(7); }
if (mode === 'slow') return setTimeout(() => {}, 60000);
if (step === 'update') {
  const all = fs.readdirSync('.', { recursive: true }).map(f => f.split(path.sep).join('/')).filter(f => f.endsWith('.ts')), uses = {};
  for (const f of all) for (const [, to] of fs.readFileSync(f, 'utf8').matchAll(/from '(.+)'/g)) (uses[path.posix.join(path.posix.dirname(f), to) + '.ts'] ??= []).push(f);
  fs.writeFileSync(data, JSON.stringify(uses));
} else if (mode.startsWith('says ')) console.log(mode.slice(5));
else {
  const uses = JSON.parse(fs.readFileSync(data, 'utf8')), users = [];
  for (const of of files) { const steps = new Map([[of, 0]]), from = new Map(); for (const f of steps.keys()) for (const u of uses[f] ?? []) if (!steps.has(u)) { steps.set(u, steps.get(f) + 1); from.set(u, f); } steps.delete(of); for (const [file, n] of steps) { const way = []; for (let f = from.get(file); f !== of; f = from.get(f)) way.unshift(f); users.push({ of, file, steps: n, way }); } }
  console.log(JSON.stringify({ users, unread: ['**/*.xyz'], notSeen: ['uses through a string'] }));
}
`;
const own = (more = {}) => ({ engine: 'own', needs: [], update: [process.execPath, 'tool.js', 'update'], ask: [process.execPath, 'tool.js', 'ask'], timeoutSeconds: 60, ...more });

// `impact` is the field of the profile, or null for a project without an engine.
async function impactProject(t, impact, { files = {}, change = () => {}, ...more } = {}) {
  const p = await claimed(t, [], { claim: false, files: { ...FILES, 'tool.js': TOOL, ...files }, ...more, change: (x, at) => { if (impact) x.impact = impact; change(x, at); } });
  return { ...p, impact: (...names) => p.wz(['check', '--impact', ...names]), usersOf: (r, of) => r.data.users.filter(u => u.of === of).map(({ of: _, way: __, ...u }) => u) };
}

module.exports = { TOOL, FILES, KNOWN, own, impactProject, user };
