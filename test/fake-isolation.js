'use strict';
// A stand-in for the isolation, so that the tests need no virtual machine, account or network (R4-23 to R4-25, R4-90, R4-91). Inside is a folder of its
// own, with the shell of this device and an own environment. What a real one would hide or refuse, a few small programs hide or refuse here, as the plan
// says: so the trial inside, the reading of its answer and the way of the files are the real ones. That a real one holds is tried on a device, with
// "wz doctor --isolation". The plan: { ready, reason, shows, open, lookup, mounts, left, search, curl, keys, variable, cut, tools, makes, builds, end, version }
const fs = require('fs'), path = require('path');
const { spawnSync, execFileSync } = require('child_process');
const windows = process.platform === 'win32', posix = p => p.replaceAll('\\', '/');

// --- Inside. Called as: node fake-isolation.js <folder> <folder to start in> <variables as JSON> <words …>
function inside([folder, cwd, set, ...words]) {
  const plan = JSON.parse(fs.readFileSync(path.join(folder, 'plan.json'), 'utf8')), home = path.join(folder, 'home'), real = text => text.replaceAll('/inside', posix(home)), { bin, agent, program } = plan.here;
  const env = { PATH: [path.join(folder, 'bin'), ...(plan.tools ? [plan.tools] : []), ...bin].join(path.delimiter), HOME: home, USERPROFILE: home, TMPDIR: home, TEMP: home, TMP: home, GIT_CONFIG_NOSYSTEM: '1', STAND_IN: posix(folder), MSYS_NO_PATHCONV: '1',
    ...(process.env.SYSTEMROOT && { SYSTEMROOT: process.env.SYSTEMROOT }), ...(plan.variable && process.env.WZ_MARKER && { LEAKED: process.env.WZ_MARKER }), ...Object.fromEntries(Object.entries(JSON.parse(set)).map(([k, v]) => [k, typeof v === 'string' ? real(v) : v])) };
  const [first, ...rest] = words.map(real), script = windows && first.startsWith(posix(home)) && !first.endsWith('.exe'); // Windows starts no script by its first line.
  const file = first === program ? process.execPath : first === 'sh' || script ? plan.here.sh : first, args = first === program ? [agent, ...rest] : script ? [first, ...rest] : rest;
  const trial = words.join(' ') === 'sh -s', input = trial ? shown(fs.readFileSync(0, 'utf8'), plan.shows ?? [], path.join(folder, 'seen')) : undefined;
  const r = spawnSync(file, args, { cwd: real(cwd), env, stdio: [trial ? 'pipe' : 'inherit', 'inherit', 'inherit'], input, windowsHide: true });
  if (r.error) console.error(r.error.message);
  process.exitCode = r.status ?? 127;
}

// This device lies open to the shell in here. So its folders are taken out of the trial, except for the places that the plan shows: those lie in a copy.
function shown(text, shows, seen) {
  const block = name => text.match(new RegExp(`^${name}\\(\\) \\{ cat <<'WZ_LIST'\\n([^]*?)\\nWZ_LIST$`, 'm'))[1], places = block('places').split('\n').map(l => l.split('\t')[1]);
  const roots = block('roots').split('\n').filter(root => fs.existsSync(root)).map((root, i) => {
    for (const rel of places) if (shows.some(s => rel.includes(s)) && fs.existsSync(path.join(root, rel))) { const to = path.join(seen, String(i), rel); fs.mkdirSync(path.dirname(to), { recursive: true }); fs.copyFileSync(path.join(root, rel), to); }
    return `${posix(seen)}/${i}`;
  });
  return text.replace(block('roots'), () => roots.join('\n'));
}

// The programs that hide and refuse. `said` holds what the plan allows, one a line.
// They start no other program, because each start takes long on Windows.
const SAID = 'has() { while IFS= read -r l; do [ "$l" = "$2" ] && return 0; done < "$STAND_IN/said/$1"; return 1; }\n';
const PROGRAMS = {
  find: `${SAID}[ -s "$STAND_IN/said/search" ] && exit 0\nfor f in "$HOME"/wz-control-*; do [ -e "$f" ] && echo "$f"; done\nfor a; do case "$a" in \\**) mark=\${a#\\*}; mark=\${mark%\\*} ;; esac; done\nwhile IFS= read -r f; do [ -n "$f" ] && echo "$f-$mark"; done < "$STAND_IN/said/finds"; exit 0`,
  curl: `${SAID}way=refused\nfor u; do [ "$u" = --noproxy ] && way=direct; done\nif has allowed "$u" || has open "$way $u"; then printf 200; exit 0; fi\nif has certificate "$way $u"; then printf 000; exit 60; fi\necho "$u" >> "$STAND_IN/refused"\n[ $way = direct ] && { printf 000; exit 7; }\nprintf 403; exit 0`,
  getent: '[ -s "$STAND_IN/said/lookup" ]',
};

// Puts the stand-in in the place of the real one, for the stand-in of the agent (test/fake-agent.js). Returns { be, made, alone, folders }.
// The trial asks for a few places of each kind, so that a test takes seconds; with `every` for all of them.
const FEW = ['~/.git-credentials', '~/.aws/**', '**/.env', '**/*.pem', '~/.claude/.credentials.json'];
function fakeIsolation(t, agent, plan = {}, { every = false } = {}) {
  const { tempFolder, git } = require('./helpers.js'), { list } = require('../adapters/isolation/index.js'), adapter = require('../adapters/claude/adapter.json');
  const all = tempFolder(t, 'wz-inside-'), id = adapter.isolation.way, before = list[id], made = [], ended = [], built = [], images = new Set();
  const own = windows ? path.resolve(git(all, '--exec-path'), '..', '..') : null, top = windows ? path.dirname(own) : null; // For example …\Git\mingw64
  const sh = windows ? path.join(top, 'usr', 'bin', 'sh.exe') : '/bin/sh', bin = windows ? [path.join(top, 'usr', 'bin'), path.join(own, 'bin'), path.dirname(process.execPath)] : [path.dirname(process.execPath), ...process.env.PATH.split(path.delimiter).filter(p => p !== agent?.folder)];
  let now = plan;
  const folderOf = name => path.join(all, name), ready = () => now.ready !== false;
  const lay = name => {
    const folder = folderOf(name), said = { search: now.search === false ? 'broken' : '', shows: now.shows ?? [], open: now.open ?? [], certificate: now.certificate ?? [], lookup: now.lookup ? 'yes' : '', finds: now.finds ?? [], allowed: (made.find(m => m.name === name).addresses).filter(() => now.allows !== false).map(a => `https://${a.replace(/:443$/, '')}/`) };
    fs.mkdirSync(path.join(folder, 'said'), { recursive: true });
    for (const [n, v] of Object.entries(said)) fs.writeFileSync(path.join(folder, 'said', n), [v].flat().map(l => `${l}\n`).join('').replace(/^\n$/, ''));
    fs.writeFileSync(path.join(all, 'mounts'), ['1 0 8:1 / / rw - ext4 /dev/sda rw', ...(now.mounts ?? []).map(([place, kind]) => `2 1 0:1 / ${place} rw - ${kind} x rw`)].join('\n') + '\n');
    fs.writeFileSync(path.join(folder, 'plan.json'), JSON.stringify({ ...now, here: { bin, sh, program: adapter.program[0], agent: agent && path.join(agent.folder, 'agent.js') } }));
  };
  list[id] = {
    id: 'stand-in', name: 'the stand-in', home: '/inside', hosts: ['host.stand-in'], mounts: ['/etc/known'], disks: posix(path.join(all, 'mounts')),
    waysOut: { window: { what: 'a window of this device can be opened from inside', text: 'r=no; while IFS= read -r l; do [ "$l" = window ] && r=yes; done < "$STAND_IN/said/shows"; echo $r' } },
    state: async () => ({ ready: ready(), version: now.version ?? '1.0', reason: ready() ? null : now.reason ?? 'its service does not run', hint: null }),
    async make({ name, purpose, image, addresses }) {
      made.push({ name, purpose, image, addresses });
      if (now.makes) throw Object.assign(new Error(now.makes));
      const folder = folderOf(name); fs.mkdirSync(path.join(folder, 'home'), { recursive: true }); fs.mkdirSync(path.join(folder, 'bin'));
      for (const [n, text] of Object.entries(PROGRAMS)) fs.writeFileSync(path.join(folder, 'bin', n), `#!/bin/sh\n${text}\n`, { mode: 0o755 });
      for (const [f, text] of Object.entries(now.left ?? {})) { const to = path.join(folder, 'home', f); fs.mkdirSync(path.dirname(to), { recursive: true }); fs.writeFileSync(to, text); }
      if (now.curl === false) fs.rmSync(path.join(folder, 'bin', 'curl'));
      lay(name);
    },
    words: (name, words, { cwd = '/inside', env = {} }) => { lay(name); return [process.execPath, __filename, folderOf(name), cwd, JSON.stringify(env), ...words]; },
    async refusals(name) {
      let text = ''; try { text = fs.readFileSync(path.join(folderOf(name), 'refused'), 'utf8'); } catch { /* None yet. */ }
      const counts = {}; for (const u of text.split('\n').filter(Boolean)) { const a = new URL(u), key = `${a.hostname}:${a.port || (a.protocol === 'http:' ? 80 : 443)}`; counts[key] = (counts[key] ?? 0) + 1; }
      return Object.entries(counts).map(([address, count]) => ({ address, count, reason: 'no rule allows it' }));
    },
    async end(name) { ended.push(name); if (now.end) throw new Error(now.end); await require('./helpers.js').remove(folderOf(name)); },
    hasImage: async tag => images.has(tag),
    async build({ folder, file, tag }) { built.push({ tag, file, files: fs.readdirSync(folder, { recursive: true, withFileTypes: true }).filter(e => e.isFile()).map(e => posix(path.relative(folder, path.join(e.parentPath, e.name)))).sort() }); if (now.builds) throw new Error(now.builds); images.add(tag); },
  };
  const translator = require('../adapters/index.js').claude, places = translator.secretPlaces;
  if (!every) translator.secretPlaces = () => places().filter(p => FEW.includes(p));
  t.after(() => { list[id] = before; translator.secretPlaces = places; });
  const found = { profile: { project: 'example-tool' }, target: { branch: 'main', commit: 'main' } };
  // A session works in a repository.
  if (agent) { git(agent.cwd, 'init', '-q', '-b', 'main'); fs.writeFileSync(path.join(agent.cwd, 'start.txt'), 'start\n'); git(agent.cwd, 'add', '-A'); git(agent.cwd, 'commit', '-qm', 'Start'); }
  return { be: next => { now = next; }, made, ended, built, images, found, alone: { unattended: true, found }, folderOf };
}

if (require.main === module) inside(process.argv.slice(2)); else module.exports = { fakeIsolation, FEW };
