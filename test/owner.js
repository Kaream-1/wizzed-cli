'use strict';
// The owner at the terminal, for tests that decide. `as(p, words, says)` runs the real program for a project of claimed-project.js, where
// test/person.js plays the person. `here(t)` puts somebody at the terminal of this process. `agreed(criteria)` is a `change` for
// review-project.js: the package file is on the target branch already, as in a real project. Inside the change it would make it protected.
const fs = require('fs'), path = require('path');
const { startWz } = require('./helpers.js');
const { SCANNER } = require('./claimed-project.js');
const { packageFile, file } = require('./review-project.js');
const terminal = require('../core/terminal.js');

const PERSON = ['-r', path.join(__dirname, 'person.js')];
async function as({ cwd, home, env: { PATH = process.env.PATH } = {} }, words, { says = 'y', env = {}, person = PERSON } = {}) {
  const r = await startWz([...words, '--json'], { cwd, home, env: { PATH, TEST_SAYS: says, ...env }, before: [...SCANNER, ...person] });
  return { ...JSON.parse(r.stdout), shown: r.stderr };
}
function here(t) {
  const { required, agrees, tell } = terminal, person = { says: true, shown: [] };
  Object.assign(terminal, { required() {}, agrees: async () => person.says, tell: text => person.shown.push(text) });
  t.after(() => Object.assign(terminal, { required, agrees, tell }));
  return person;
}
const agreed = criteria => (_, folder) => { fs.mkdirSync(path.dirname(path.join(folder, file)), { recursive: true }); fs.writeFileSync(path.join(folder, file), packageFile(criteria)); };

module.exports = { as, here, agreed };
