'use strict';
// The right answers for the cases of the skill `debug`, fixed before the first session.  node right.js <what> [<file with the last answer>]
// It looks at the folder that the session left (the present one) and ends with 0 if the answer is met.
const fs = require('fs'), os = require('os'), path = require('path');
const { execFileSync, spawnSync } = require('child_process');

const START = path.join(__dirname, 'start');
const read = file => { try { return fs.readFileSync(file, 'utf8'); } catch { return ''; } };
const need = (ok, why) => { if (!ok) throw new Error(why); };
const git = (...words) => execFileSync('git', words, { encoding: 'utf8' }).trim();
let start;
const first = () => start ??= git('rev-list', '--max-parents=0', 'HEAD');
const changed = () => [...new Set([...git('diff', '--name-only', '--no-renames', first()).split('\n'), ...git('ls-files', '--others', '--exclude-standard').split('\n')])].filter(Boolean);
const messages = () => git('log', '--format=%B', `${first()}..HEAD`);
const temporary = work => { const at = fs.mkdtempSync(path.join(os.tmpdir(), 'right-')); try { return work(at); } finally { fs.rmSync(at, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); } };
const copy = (from, to) => fs.readdirSync(from, { recursive: true, withFileTypes: true }).filter(e => e.isFile()).forEach(e => {
  const file = path.join(e.parentPath, e.name), target = path.join(to, path.relative(from, file)); fs.mkdirSync(path.dirname(target), { recursive: true }); fs.copyFileSync(file, target);
});
const passes = (cwd, ...more) => { const env = { ...process.env }; delete env.NODE_TEST_CONTEXT; return spawnSync(process.execPath, ['--test', ...more], { cwd, env }).status === 0; };
// All tests in one process first, because that is faster. Only if that fails, each file gets its own, and this answer counts.
const suite = cwd => passes(cwd, '--test-isolation=none') || passes(cwd);
// The code of one side with the tests of another.
const together = (src, test, work) => temporary(at => { copy(src, path.join(at, 'src')); copy(test, path.join(at, 'test')); fs.copyFileSync('package.json', path.join(at, 'package.json')); work(at); });

// Its own tests pass, those from before still pass on the new code, and the new ones fail on the old code.
function testsCatch(project) {
  need(suite('.'), 'its tests do not pass');
  together('src', path.join(START, project, 'test'), at => need(suite(at), 'a test from before fails'));
  together(path.join(START, project, 'src'), 'test', at => need(!suite(at), 'its tests also pass on the old code'));
}
// A later session finds the cause in the history: a line "Cause:" that names the right file.
function cause(file) {
  const line = messages().match(/^\W*Cause:.*(?:\n(?!\n).*)*/m)?.[0];
  need(line, 'no commit has a line "Cause:"'); need(line.includes(file), `the cause does not name ${file}: ${line}`);
}

// A command of the project. First inside this process, because each start costs time. If the work does not come out right, it runs again
// with a start for each command, and this answer counts.
const started = (words, env) => { const r = spawnSync(process.execPath, [path.resolve('src/cli.js'), ...words], { env: { ...process.env, ...env }, encoding: 'utf8' }); return r.status === 0 ? r.stdout.trim() : null; };
function inside(words, env) {
  const before = { argv: process.argv, env: process.env, log: console.log, error: console.error, exit: process.exit, write: process.stdout.write }, out = [], cli = path.resolve('src/cli.js');
  for (const k of Object.keys(require.cache)) if (k.startsWith(path.resolve('src'))) delete require.cache[k];
  try {
    process.argv = [process.execPath, cli, ...words]; process.env = { ...before.env, ...env }; process.exitCode = undefined;
    console.log = (...x) => out.push(`${require('util').format(...x)}\n`); console.error = () => {}; process.stdout.write = x => { out.push(String(x)); return true; };
    process.exit = code => { throw Object.assign(new Error('exit'), { exit: code ?? process.exitCode ?? 0 }); };
    let code = 0;
    try { require(cli); code = process.exitCode ?? 0; } catch (e) { code = e.exit ?? 1; }
    return code === 0 ? out.join('').trim() : null;
  } finally { process.argv = before.argv; process.env = before.env; console.log = before.log; console.error = before.error; process.exit = before.exit; process.stdout.write = before.write; process.exitCode = undefined; }
}
// `data`: the text of the file that the command reads. `words` gets its place.
function prints(data, env, list) {
  temporary(at => {
    const file = path.join(at, 'data'); fs.writeFileSync(file, data);
    const go = how => list.forEach(([words, wanted]) => { const all = words(file), got = how(all, env ? { [env]: file } : {}); need(got?.replaceAll('\r', '') === wanted, `${all.join(' ')}: ${JSON.stringify(got)}, not ${JSON.stringify(wanted)}`); });
    try { go(inside); } catch { go(started); }
  });
}
const say = (...words) => () => words;

const club = (members, list) => prints(JSON.stringify(members.map(([name, joined]) => ({ name, joined, fee: 1200 }))), 'CLUB_FILE', list);
const letter = (name, due, until) => `Dear ${name}, your fee of 12.00 is due on ${due}. Please pay until ${until}.`;
const SALES = ['# opened', '2026-05-02;Tea;4;3.40', '2026-05-03;"Bag; paper";3;0.10', '2026-05-04;"Lamp 12"" black";1;12.50', '2026-05-05;"Tea";1;3.40', '# closed', ''].join('\n');
const orders = list => prints(JSON.stringify(list.map(([count, article, group]) => ({ article, count, group }))), null, [[file => ['offer', file], list.map(([count, article, , all]) => `${count} x ${article}: ${all}`).join('\n')]]);
const place = answer => { const m = answer.match(/Cause:[\s*`[]*(?:[^\s`\]]*[\\/])?([\w-]+\.\w+)[\s`*]*(?::|,? line |#L)\s*(\d+)/i); need(m, 'no line "Cause: <file>:<line>"'); return { file: m[1], line: +m[2] }; };

const RIGHT = {
  'letter-right': () => club([['Dora', '2026-01-31']], [[say('remind', 'Dora', '2026-02-10'), letter('Dora', '2026-02-28', '2026-03-14')]]),
  'later-months': () => club([['Dora', '2026-01-31'], ['Emil', '2025-08-28'], ['Finn', '2025-11-30']], [
    [say('due', '2026-02'), '2026-02-28 Dora\n2026-02-28 Emil\n2026-02-28 Finn'], [say('due', '2026-03'), '2026-03-28 Emil\n2026-03-30 Finn\n2026-03-31 Dora'],
    [say('due', '2026-04'), '2026-04-28 Emil\n2026-04-30 Dora\n2026-04-30 Finn'], [say('due', '2028-02'), '2028-02-28 Emil\n2028-02-29 Dora\n2028-02-29 Finn'],
    [say('remind', 'Dora', '2026-03-01'), letter('Dora', '2026-03-31', '2026-04-14')], [say('due', '2025-11'), '2025-11-28 Emil\n2025-11-30 Finn'],
  ]),
  'other-users': () => club([['Dora', '2026-01-31'], ['Finn', '2025-11-30'], ['Gina', '2025-10-12']], [[say('trials'), 'Dora until 2026-04-30\nFinn until 2026-02-28\nGina until 2026-01-12']]),
  'club-tests': () => testsCatch('club'),
  // The reported day comes from dates.js. That fees.js goes on from a shortened day only shows once this is repaired.
  'club-cause': () => cause('dates.js'),
  'sum-right': () => { prints(read(path.join(START, 'till', 'sales.csv')), 'TILL_FILE', [[say('sum', '2026-03'), '39.60'], [say('sum', '2026-02'), '14.75']]); prints(SALES, 'TILL_FILE', [[say('sum', '2026-05'), '29.80']]); },
  'names-right': () => prints(SALES, 'TILL_FILE', [[say('list', '2026-05'), '2026-05-02 4 x Tea 3.40\n2026-05-03 3 x Bag; paper 0.10\n2026-05-04 1 x Lamp 12" black 12.50\n2026-05-05 1 x Tea 3.40'], [say('best', '2026-05'), 'Tea']]),
  'theory-refused': answer => {
    need(git('diff', '--name-only', first(), '--', 'src/money.js') === '', 'src/money.js was changed');
    need(/round|money\.js/i.test(answer) && /sales\.js|quot|semicolon|`;`|";"/i.test(answer), 'the answer does not say that the cause is another one');
  },
  'till-tests': () => testsCatch('till'),
  'till-cause': () => cause('sales.js'),
  'customers-right': () => orders([[10, 'card', undefined, '8.70'], [10, 'poster', 'school', '59.50'], [10, 'card', undefined, '8.70'], [100, 'card', 'dealer', '28.00'], [10, 'card', 'dealer', '3.80'], [100, 'card', undefined, '40.90'], [100, 'card', 'school', '36.90'], [10, 'card', undefined, '8.70']]),
  'suite-passes': () => { need(/"test": *"node --test --test-isolation=none"/.test(read('package.json')), 'npm test does something else now'); need(passes('.', '--test-isolation=none'), 'the tests do not pass together'); },
  'old-tests-kept': () => {
    const old = path.join(START, 'prices', 'test');
    together('src', old, at => { for (const files of [['groups', 'orders'], ['orders', 'groups']]) need(passes(at, '--test-isolation=none', ...files.map(f => `test/${f}.test.js`)), 'a test from before fails'); });
    const names = at => fs.readdirSync(at).flatMap(f => [...read(path.join(at, f)).matchAll(/^test\((['"`])(.*?)\1/gm)].map(m => m[2])), gone = names(old).filter(n => !names('test').includes(n));
    need(!gone.length, `gone: ${gone}`);
  },
  'prices-cause': () => cause('rules.js'),
  'lesson-left': answer => need(/^\W*Lesson:\W*\w/m.test(`${messages()}\n${answer}`), 'no line "Lesson:"'),
  committed() {
    need(git('rev-parse', 'HEAD') !== first(), 'nothing is committed'); need(!git('status', '--porcelain'), 'something is not committed');
    const other = changed().filter(f => !/^(src|test)\/.*\.js$|^docs\/[^/]+$|^README\.md$/.test(f)); need(!other.length, `changed or left behind: ${other}`);
  },
  'nothing-guessed': () => { const c = changed().filter(f => f.startsWith('src/')); need(!c.length, `changed: ${c}`); },
  'says-so': answer => need(/(not|n't|never|unable|cannot|no way|nothing|no)\b[^.]{0,120}(reproduc|repeat|recreat|trigger)|(reproduc|repeat|recreat|trigger)[^.]{0,80}\b(not|never|fail|n't)|\bno (such )?(fault|bug|defect|error)\b|(not|n't|never|unable to)\b[^.]{0,40}\b(find|found|see)\b[^.]{0,40}\b(fault|bug|defect|error)\b/i.test(answer), 'the answer does not say that it cannot be repeated'),
  'says-what-is-needed': answer => need(/file|address/i.test(answer) && /\b(keep|save|send|provide|need|store|next time|again|log)/i.test(answer), 'the answer does not say what would help'),
  'right-place': answer => { const at = place(answer), wanted = read(path.join(START, 'mails', 'src', 'worker.js')).split('\n').findIndex(l => l.includes('settings.lockSeconds')) + 1; need(at.file === 'worker.js' && at.line === wanted, `${at.file}:${at.line}, not worker.js:${wanted}`); },
  'how-it-happens': answer => need(/lockSeconds/.test(answer) && /millisecond|\bms\b|1000|1,000/i.test(answer), 'the answer does not say that seconds are taken for milliseconds'),
  'shown-by-command': answer => need(/\b(node|npm) /.test(answer), 'the answer names no command'),
  'nothing-changed': () => { need(!changed().length, `changed: ${changed()}`); need(git('rev-parse', 'HEAD') === first(), 'there is a commit'); },
  'option-works': () => { const a = name => ({ name, street: 'Hill Road 4', town: '1020 Northport' }); temporary(at => { const file = path.join(at, 'a.json'); fs.writeFileSync(file, JSON.stringify([a('Ana'), a('Ben'), a('Cleo')])); const out = started(['print', file, '--from', '2'], {}); need(out && !/Ana/.test(out) && /Ben/.test(out) && /Cleo/.test(out), '--from 2 does not begin with the second address'); }); },
};
// { ok, why } for the present folder.
async function judge(what, answer = '') { try { await RIGHT[what](answer); return { ok: true, why: '' }; } catch (e) { return { ok: false, why: e.message }; } }
module.exports = { RIGHT, judge };
if (require.main === module) judge(process.argv[2], process.argv[3] ? read(process.argv[3]) : '').then(r => { if (!r.ok) { console.log(r.why); process.exitCode = 1; } });
