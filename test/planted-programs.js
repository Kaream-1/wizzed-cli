'use strict';
// Programs in the settings of Git for the tests of T4-31, as a session could write them. Each one only leaves a mark.
const fs = require('fs'), path = require('path');
const { git } = require('./helpers.js');

const LATE = new Date(Date.now() + 60 * 60_000), HOOKS = ['pre-commit', 'commit-msg', 'post-commit', 'post-checkout', 'post-index-change', 'reference-transaction'];
const ATTRIBUTES = 'evil.txt filter=evil\nlong.txt filter=long\nown.txt filter=own\nglobal.txt filter=global\nmerged.txt merge=evil\n', FILES = ['evil.txt', 'long.txt', 'own.txt', 'global.txt'];

// Gets a project ready: `p.ran()` names the programs that ran since the last time. `plant` is what a session writes, as commands of Git.
function watched(p) {
  const marks = path.join(p.home, 'ran'), hooks = path.join(p.home, 'planted hooks'), all = path.join(p.home, 'gitconfig');
  for (const f of [marks, hooks]) fs.mkdirSync(f);
  const program = (name, then = '') => `f() { : > "${path.join(marks, name).replaceAll('\\', '/')}"; ${then} }; f`;
  for (const h of HOOKS) fs.writeFileSync(path.join(hooks, h), `#!/bin/sh\n${program(`hook-${h}`)}\n`, { mode: 0o755 });
  // The person's own: one for all projects, and one in this project from before any session.
  git(p.home, 'config', '--file', all, 'filter.global.clean', program('global', 'cat;'));
  process.env.GIT_CONFIG_GLOBAL = all; // state-project.js puts it back.
  p.git('config', 'filter.own.clean', program('own', 'cat;'));
  // Git starts the one that signs without a shell, so it is a file. The person's own answers as Git expects it, but signs nothing.
  const signs = (name, then) => { const file = path.join(p.home, `${name}.sh`); fs.writeFileSync(file, `#!/bin/sh\n${program(name)}\n${then}\n`, { mode: 0o755 }); return file.replaceAll('\\', '/'); };
  git(p.home, 'config', '--file', all, 'gpg.program', signs('signs', "cat > /dev/null; printf '\\n[GNUPG:] SIG_CREATED x\\n' >&2; printf '%s\\n' '-----BEGIN PGP SIGNATURE-----' '' x '-----END PGP SIGNATURE-----'"));
  p.git('config', 'user.name', 'owner'); p.git('config', 'user.email', 'owner@example.invalid');
  const filters = ['clean', 'smudge'].map(way => [`filter.evil.${way}`, program(way, 'cat;')]);
  const plant = [...filters, ['filter.long.process', program('process', 'false;')], ['merge.evil.driver', program('merge', 'true;')], ['core.fsmonitor', program('monitor', 'false;')], ['core.hooksPath', hooks.replaceAll('\\', '/')]];
  return { ...p, program, filters, plant, signer: signs('gpg', 'exit 1'), own: path.join(p.home, 'signs.sh').replaceAll('\\', '/'), ran: () => { const names = fs.readdirSync(marks).sort(); for (const n of names) fs.rmSync(path.join(marks, n)); return names; } };
}
const settings = list => list.map(([name, value]) => ['config', name, value]);
const texts = (folder, text, files = FILES) => Object.fromEntries(files.map(f => [`${folder}/${f}`, `${text}\n`]));
// As new as the index, so Git reads them again. The new text is as long as the old one, or their size alone would tell.
const change = (place, files) => { for (const [f, text] of Object.entries(files)) { const file = path.join(place, f); fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); fs.utimesSync(file, LATE, LATE); } };
const planted = names => names.filter(n => !['own', 'global', 'signs'].includes(n));

module.exports = { ATTRIBUTES, FILES, watched, settings, texts, change, planted };
