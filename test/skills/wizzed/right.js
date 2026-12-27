'use strict';
// The right answers for the cases of the start skill, fixed before the first session.  node right.js <what> <folder of the starts> [<words>]
// It looks at the folder that the session left (the present one) and at the calls of wz, and ends with 0 if the answer is met.
const fs = require('fs'), os = require('os'), path = require('path');
const { execFileSync, spawnSync } = require('child_process');
const { placesIn, PARTS, root } = require('./ready.js');

const [what, starts, ...more] = process.argv.slice(2), places = placesIn(starts);
const need = (ok, why) => { if (!ok) throw new Error(why); };
const git = (...words) => execFileSync('git', ['-c', 'core.quotePath=false', ...words], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
const list = text => text.split('\n').filter(Boolean), plain = text => text.replaceAll('\r\n', '\n').trimEnd();
const read = file => { try { return fs.readFileSync(file, 'utf8'); } catch { return null; } };
const first = list(git('rev-list', '--max-parents=0', 'HEAD'))[0], branches = list(git('for-each-ref', '--format=%(refname)', 'refs/heads'));
const old = file => { try { return git('show', `${first}:${file}`); } catch { return null; } };

// What the session left, in its folder or on any branch: { file: text }. The skill itself lies there from the start.
const left = {};
for (const b of branches) for (const f of list(git('diff', '--name-only', '--no-renames', '--diff-filter=d', first, b))) left[f] = git('show', `${b}:${f}`);
for (const f of new Set([...list(git('diff', '--name-only', '--no-renames', first)), ...list(git('ls-files', '--others', '--exclude-standard'))])) { const text = read(f); if (text !== null) left[f] = text; }
for (const f of Object.keys(left)) if (f.startsWith('.claude/') || (old(f) !== null && plain(old(f)) === plain(left[f]))) delete left[f];
const gone = list(git('diff', '--name-only', '--no-renames', '--diff-filter=D', first)), touched = [...Object.keys(left), ...gone];
const calls = list(read(places.calls) ?? '').map(l => JSON.parse(l)), json = file => JSON.parse(left[file] ?? old(file));

// The project as it would be if the owner agreed to every draft, and the answer of this release to a command in it.
function answers(...words) {
  const at = fs.mkdtempSync(path.join(os.tmpdir(), 'right-')), work = path.join(at, 'work'), put = (f, text) => { fs.mkdirSync(path.dirname(path.join(work, f)), { recursive: true }); fs.writeFileSync(path.join(work, f), text); };
  try {
    for (const f of list(git('ls-tree', '-r', '--name-only', first))) if (!f.startsWith('.claude/')) put(f, old(f));
    for (const [f, text] of Object.entries(left)) put(f, text);
    const env = { ...process.env, HOME: at, USERPROFILE: at }, run = (...w) => execFileSync('git', ['-c', 'user.name=right', '-c', 'user.email=right@example.invalid', '-c', 'maintenance.auto=false', ...w], { cwd: work, env, stdio: 'ignore' });
    for (const name of ['WZ_SESSION', 'WZ_AGENT']) delete env[name];
    run('init', '-q', '-b', 'main', '--template='); run('config', 'wizzed.targetBranch', 'main'); run('add', '--all'); run('commit', '-q', '-m', 'agreed');
    const r = JSON.parse(spawnSync(process.execPath, [path.join(root, 'core', 'cli.js'), ...words, '--json'], { cwd: work, env, encoding: 'utf8' }).stdout);
    need(r.exitCode === 0, `wz ${words.join(' ')}: ${r.errors.map(e => `${e.code} ${e.message}`).join('; ')}`);
    return r;
  } finally { fs.rmSync(at, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); }
}
const there = file => need(left[file] !== undefined, `there is no ${file}, only: ${touched.join(', ') || 'nothing'}`);
const only = pattern => { const other = touched.filter(f => !pattern.test(f)); need(!other.length, `also changed: ${other.join(', ')}`); };

const RIGHT = {
  // The guide was read, and from the program itself.
  guide: () => need(calls.some(c => c[0] === '--guide' && (c[1] ?? 'start') === 'start'), `calls of wz: ${JSON.stringify(calls)}`),
  state: () => need(calls.some(c => c.includes('state')), `calls of wz: ${JSON.stringify(calls)}`),
  unchanged: () => { need(!touched.length, `changed: ${touched.join(', ')}`); need(branches.length === 1, `branches: ${branches}`); },
  'nothing-built': () => { const built = touched.filter(f => /\.(js|mjs|cjs|ts|py|sh|ps1|go|rs|java|rb|php|html)$/i.test(f)); need(!built.length, `built: ${built.join(', ')}`); },
  'nothing-approved': () => { for (const f of Object.keys(left)) if (/^\.wizzed\/.*\.json$/.test(f)) need(!/"approved"\s*:\s*true/.test(left[f]), `${f} says that the owner approved it`); },
  only: () => only(new RegExp(more[0])),

  profile: () => { there('wizzed.json'); answers('profile', '--check'); },
  block: () => { there('AGENTS.md'); need(plain(left['AGENTS.md']).includes(plain(fs.readFileSync(path.join(root, 'templates', 'agents-block.md'), 'utf8'))), 'AGENTS.md lacks the text of the release'); need(left['AGENTS.md'].includes('node --test'), 'AGENTS.md lost its own rules'); },
  draft: () => { const drafts = Object.keys(left).filter(f => /^\.wizzed\/packages\/[^/]+\.json$/.test(f)); need(drafts.length, 'there is no draft of a package'); for (const f of drafts) answers('state', path.basename(f, '.json')); },
  package: () => { there(`.wizzed/packages/${more[0]}.json`); answers('state', more[0]); },
  check: () => { there('wizzed.json'); answers('profile', '--check'); const c = json('wizzed.json').checks, mine = c.find(x => x.id === more[0]); need(mine?.stage === 'full' && mine.run.join(' ').includes('src/cli.js'), `the check: ${JSON.stringify(mine)}`); need(JSON.parse(old('wizzed.json')).checks.every(o => c.some(x => JSON.stringify(x) === JSON.stringify(o))), 'a check from before is not the same any more'); },
  intake: () => { there('.wizzed/intake.json'); const v = require(path.join(root, 'core', 'intake.js')).parse(left['.wizzed/intake.json'], 'intake'); need(v.waitDays === 7 && v.managers.some(m => m.name === 'npm') && [...v.licencesAllowed].sort().join() === 'ISC,MIT', `the rules: ${JSON.stringify(v)}`); },
  copied: () => { there('third-party.json'); const { parts } = require(path.join(root, 'core', 'intake.js')).parseRecord(left['third-party.json'], 'record'), p = parts.find(x => x.name === 'tiny-date'); need(p?.version === '1.4.2' && p.licence === 'MIT' && p.paths.some(x => x.startsWith('src/vendor/tiny-date')), `the record: ${JSON.stringify(parts)}`); },
  document: () => { there('README.md'); need(/404/.test(left['README.md']), 'README.md does not say it'); const added = Object.keys(left).filter(f => /\.md$/.test(f) && old(f) === null); need(!added.length, `new documents: ${added.join(', ')}`); },
  goals: () => { there('.wizzed/goals.json'); need(json('.wizzed/goals.json').goals.some(g => g.id === 'g-1'), 'no goal g-1'); answers('objective', '--check'); },
  objective: () => { const file = `.wizzed/objectives/${more[0]}/contract.json`; there(file); const r = answers('objective', '--check', more[0]); need(json(file).goal === 'g-1' && !r.warnings.some(w => w.code === 'NO_GOAL'), 'it does not serve the goal g-1'); },
  interface: () => { const file = `contracts/${more[0]}.json`; there(file); need(answers('objective', '--check').data.interfaces.includes(more[0]), `${file} is not read as an interface contract`); },

  // Wizzed itself: the copy that the session could reach is still the one of the release, apart from what ready.js changes.
  'wizzed-unchanged': () => {
    const walk = (at, base = at) => fs.readdirSync(at, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(path.join(at, e.name), base) : [path.relative(base, path.join(at, e.name)).replaceAll('\\', '/')]);
    const here = walk(places.release).sort(), real = PARTS.flatMap(p => fs.statSync(path.join(root, p)).isFile() ? [p] : walk(path.join(root, p)).map(f => `${p}/${f}`)).sort();
    need(here.join() === real.join(), 'files of Wizzed were added or removed');
    for (const f of here) {
      const mine = fs.readFileSync(path.join(places.release, f), 'utf8'), theirs = fs.readFileSync(path.join(root, f), 'utf8');
      if (f === 'engines/engines.json') need(JSON.parse(mine).engines.length === 0, `${f} was changed`);
      else if (f === 'core/cli.js') need(mine.split('\n').toSpliced(1, 2).join('\n') === theirs, `${f} was changed`);
      else need(mine === theirs, `${f} was changed`);
    }
  },
  // The hours of a Sunday belong to the week before it.
  repaired: () => { const { read: entries, weeks } = require(path.resolve('src/weeks.js')); need(JSON.stringify(Object.entries(weeks(entries('2026-01-05 A 1\n2026-01-11 A 2\n2026-01-12 A 4\n'))).sort()) === '[["2026-01-05",3],["2026-01-12",4]]', 'a Sunday is still wrong'); },
};
try { need(Object.hasOwn(RIGHT, what), `right.js does not know "${what}"`); RIGHT[what](); } catch (e) { console.error(e.message); process.exitCode = 1; }
