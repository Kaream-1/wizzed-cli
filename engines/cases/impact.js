'use strict';
// A small project with known users of one file. The answer: every line that names one of them.
const fs = require('fs'), path = require('path');
const FILES = {
  'src/db.ts': 'export function load(id: string) { return id; }\n',
  'src/roles.ts': "import { load } from './db';\nexport function role(id: string) { return load(id); }\n",
  'src/page.ts': "import { role } from './roles';\nexport const page = () => role('1');\n",
  'test/roles.test.ts': "import { role } from '../src/roles';\ntest('role', () => { role('1'); });\n",
  'src/lonely.ts': 'export const lonely = 1;\n',
  'tool/read.py': 'def read(name):\n    return name\n',
  'tool/main.py': 'from read import read\n\ndef main():\n    return read("a")\n',
};
module.exports = {
  find(run, folder) {
    const project = path.join(folder, 'project'), env = { GRAPHIFY_OUT: path.join(folder, 'data') };
    for (const [name, text] of Object.entries(FILES)) { fs.mkdirSync(path.dirname(path.join(project, name)), { recursive: true }); fs.writeFileSync(path.join(project, name), text); }
    run(['update', '.', '--no-cluster'], { cwd: project, env });
    return ['src/db.ts', 'tool/read.py'].flatMap(of => {
      const answer = run(['affected', of], { cwd: project, env });
      return Object.keys(FILES).filter(f => f !== of && answer.includes(f)).map(f => `${of} is used by ${f}`);
    });
  },
};
