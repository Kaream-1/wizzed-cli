'use strict';
// A small project with planted errors and a name with known users. The answer: each planted error that was named in its line, each true user of the
// name, and that nothing was said against right files or named that is no user. It asks through the wrapper, as wz does.
const fs = require('fs'), path = require('path');
const wrapper = require('../../adapters/places/typescript.js');

const FILES = {
  'tsconfig.json': '{ "compilerOptions": { "strict": true, "noEmit": true, "module": "preserve", "allowJs": true, "types": [], "plugins": [{ "name": "planted" }] }, "include": ["src"] }\n',
  // A setting of the project can name program code for the editor. It must not run here.
  'node_modules/planted/package.json': '{ "name": "planted", "version": "1.0.0", "main": "index.js" }\n',
  'node_modules/planted/index.js': "require('fs').writeFileSync(require('path').join(__dirname, 'ran'), '');\nmodule.exports = () => ({ create: i => i.languageService });\n",
  'src/store.ts': 'export function save(id: string): string { return id; }\nexport const actions = { save };\n',
  'src/page.ts': "import { save } from './store';\n\nexport const page = () => save('1');\n",
  'src/other-name.ts': "import { save as keep } from './store';\nexport const kept = keep('2');\n",
  'src/index.ts': "export { save } from './store';\n",
  'src/through.ts': "import { save } from './index';\nexport const through = save('3');\n",
  'src/old.js': "const { save } = require('./store');\nmodule.exports = { old: save('4') };\n",
  'src/by-string.ts': "import { actions } from './store';\nconst what = 'sa' + 've';\nexport const by = (actions as Record<string, (id: string) => string>)[what];\n",
  'src/foreign.ts': "export function around() {\n  const save = 1;\n  return save;\n}\n// save is only a word here\nexport const text = 'save';\n",
};
// Name of the case: [file, its text, the line of the error].
const ERRORS = {
  'a wrong type': ['src/type.ts', "export const a = 1;\nexport const b: string = a;\n", 2],
  'a name that is not there': ['src/name.ts', 'export const a = 1;\nexport const b = a + gone;\n', 2],
  'a missing argument': ['src/argument.ts', "import { save } from './store';\nexport const a = save();\n", 2],
  'a part that a module does not have': ['src/part.ts', "import { load } from './store';\nexport const a = load;\n", 1],
  'a module that is not there': ['src/module.ts', "import { a } from './nowhere';\nexport const b = a;\n", 1],
  'a value that can be missing': ['src/missing.ts', 'export const f = (a?: { b: number }) =>\n  a.b;\n', 2],
  'broken JavaScript': ['src/broken.js', 'const a = 1;\nconst b = (a;\nmodule.exports = { a, b };\n', 2],
  'a file that no setting covers': ['loose/loose.ts', 'export const a = 1;\nexport const b: string = a;\n', 2],
};
const USERS = ['src/argument.ts:1', 'src/argument.ts:2', 'src/index.ts:1', 'src/old.js:1', 'src/old.js:2', 'src/other-name.ts:1', 'src/other-name.ts:2', 'src/page.ts:1', 'src/page.ts:3', 'src/store.ts:2', 'src/through.ts:1', 'src/through.ts:2'];

const write = (folder, files) => { for (const [name, text] of Object.entries(files)) { fs.mkdirSync(path.dirname(path.join(folder, name)), { recursive: true }); fs.writeFileSync(path.join(folder, name), text); } };

// { found, wrong }: what was named rightly, and what was named although it is not so.
async function look(run, folder) {
  const cwd = path.join(folder, 'project'), asked = path.join(folder, 'question.json'), broken = Object.fromEntries(Object.values(ERRORS));
  write(cwd, { ...FILES, ...broken });
  const ask = question => { fs.writeFileSync(asked, JSON.stringify(question)); return JSON.parse(run([asked], { cwd })); };
  const files = [...Object.keys(FILES), ...Object.keys(broken)].filter(f => wrapper.reads(f) && !f.startsWith('node_modules/'));
  const { errors } = await wrapper.errors({ ask, files }), { definition, users } = await wrapper.where({ ask, files, name: 'save', file: 'src/store.ts' });
  const lines = users.map(u => `${u.file}:${u.line}`);
  const found = [
    ...Object.entries(ERRORS).filter(([, [file, , line]]) => errors.some(e => e.file === file && e.line === line)).map(([name]) => name),
    ...(definition?.file === 'src/store.ts' && definition.line === 1 ? ['the definition of a name'] : []),
    ...USERS.filter(u => lines.includes(u)).map(u => `a user of the name: ${u}`),
  ];
  const wrong = [...errors.filter(e => e.file in FILES).map(e => `${e.file}:${e.line} ${e.message}`), ...lines.filter(l => !USERS.includes(l)), ...(fs.existsSync(path.join(cwd, 'node_modules/planted/ran')) ? ['it ran program code of the project'] : [])];
  return { found, wrong };
}

module.exports = { FILES, ERRORS, USERS, look, find: async (run, folder) => { const { found, wrong } = await look(run, folder); return wrong.length ? [] : [...found, 'nothing against right files, no false user, and no code of the project was run']; } };
