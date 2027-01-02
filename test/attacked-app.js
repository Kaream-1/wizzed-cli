'use strict';
// The sample application described for the two steps of R6-33: the permission of its owner, its sign-in, and what belongs to whom.
const fs = require('fs'), path = require('path');
const { tempFolder } = require('./helpers.js');
const { changed, run, planted } = require('./changed-project.js');
const { plant } = require('./sample-app/faults.js');

const TARGET = { schemaVersion: 1, target: '.', owner: 'the library', whyAllowed: 'own product', actions: ['observe', 'attack-test'], environment: 'test copy', approvedBy: 'owner' };
const ATTACKS = {
  signIn: { request: 'POST /sign-in', send: { name: '{account}', password: '{password}' } }, signOut: 'POST /sign-out', accounts: ['reader-one', 'reader-two', 'desk-one'],
  own: [{ request: 'GET /my/loans/1', account: 'reader-one' }, { request: 'POST /my/loans/1/return', account: 'reader-one' }], only: [{ request: 'GET /desk/', accounts: ['desk-one'] }], inputs: ['GET /en/?q={input}', 'GET /export?file={input}'],
};
const SECURITY = { schemaVersion: 1, running: { site: { run: ['node', 'server.js', '{port}'] }, pages: ['/en/', '/sign-in'] } };
const write = (name, value) => folder => fs.writeFileSync(path.join(folder, name), JSON.stringify(value));
const attacked = { before: folder => { write('target.json', TARGET)(folder); write('security.json', { ...SECURITY, attacks: ATTACKS })(folder); } };
const FOUND = planted('R6-33', 'running'), FIRST = FOUND.slice(0, 5), SECOND = FOUND.slice(5), AT_ONCE = 3;

async function several(list, work) { const left = [...list]; await Promise.all(Array.from({ length: AT_ONCE }, async () => { for (let next; (next = left.shift());) await work(next); })); }

// look(ids): the check on a copy of one project with these weaknesses. To make the project takes longer than the check, and the check reads the files as they lie there.
function copies(t, more) {
  const { cwd, base } = changed(t, [], more), project = path.dirname(cwd);
  return ids => { const to = path.join(tempFolder(t), 'copy'); fs.cpSync(project, to, { recursive: true }); return run('security', ['running'], { cwd: plant(path.join(to, path.basename(cwd)), ids), env: { WZ_BASE: base } }); };
}

module.exports = { copies, TARGET, ATTACKS, SECURITY, FOUND, FIRST, SECOND, write, attacked, several };
