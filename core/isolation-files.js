'use strict';
// The files of a worktree go into an isolation and come back as a bundle of Git: as data, never as a folder that both sides see (R4-91). So nothing that
// a session writes there, such as settings or hooks of Git, is ever run with the rights of wz, and no commit leaves by a push from inside.
const fs = require('fs'), path = require('path');
const { EXIT, WzError } = require('./envelope.js');
const { git } = require('./git.js');
const { guard } = require('./git-settings.js');
const { treeOf } = require('./checkpoint.js');

const WZ = ['-c', 'user.name=wz', '-c', 'user.email=wz@localhost'];
const MOST = 512 * 1024 * 1024; // What comes out is kept in memory for a moment.
const refs = id => ({ head: `refs/wz/isolation/${id}/head`, files: `refs/wz/isolation/${id}/files`, out: `refs/wz/isolation/${id}/out`, left: `refs/wz/isolation/${id}/left` });
const sh = word => `'${String(word).replaceAll("'", "'\\''")}'`;

const commitOf = async (root, tree, parent, text) => (await git([...WZ, 'commit-tree', tree, '-p', parent, '-m', text], { cwd: root })).stdout;
const forget = async (root, id) => { for (const ref of Object.values(refs(id))) await git(['update-ref', '-d', ref], { cwd: root, accept: [0, 1, 128] }); };

// Packs the worktree `place`: its branch, and its files as they are, committed or not. { id, bundle, branch, head, files }
async function pack({ id, place, settings, folder }) {
  const r = refs(id), { stdout: head } = await git(['rev-parse', 'HEAD'], { cwd: place }), { stdout: named } = await git(['symbolic-ref', '--quiet', '--short', 'HEAD'], { cwd: place, accept: [0, 1] });
  const { tree } = await treeOf(place, settings), files = await commitOf(place, tree, head, 'The files as they were at the start'), bundle = path.join(folder, 'in.bundle');
  await git(['update-ref', r.head, head], { cwd: place });
  await git(['update-ref', r.files, files], { cwd: place });
  await git(['bundle', 'create', '--quiet', bundle, r.head, r.files], { cwd: place });
  return { id, bundle, branch: named || null, head, files, tree };
}

// The text for the shell inside that unpacks it into `folder`. Who commits is the same as in the worktree. There is no remote repository in it.
function unpack({ id, branch }, { file, folder, name, email }) {
  const r = refs(id);
  return ['set -e', `mkdir -p ${sh(folder)}`, `cd ${sh(folder)}`, 'git init --quiet', `git fetch --quiet --no-tags ${sh(file)} ${sh(`+${r.head}:refs/wz/head`)} ${sh(`+${r.files}:refs/wz/files`)}`,
    branch ? `git checkout --quiet -B ${sh(branch)} refs/wz/head` : 'git checkout --quiet --detach refs/wz/head', 'git read-tree -u --reset refs/wz/files', 'git read-tree refs/wz/head', 'git update-index -q --refresh || true',
    `git config user.name ${sh(name || 'wz')}`, `git config user.email ${sh(email || 'wz@localhost')}`, `rm -f ${sh(file)}`].join('\n');
}

// The text that packs again what is there now and writes the bundle to the standard output.
function repack({ id, branch }, { folder }) {
  const r = refs(id);
  return ['set -e', `cd ${sh(folder)}`, `head=$(git rev-parse --verify ${branch ? sh(`refs/heads/${branch}^{commit}`) : 'HEAD^{commit}'})`, 'index=$(git rev-parse --git-path wz-index)', 'cp "$(git rev-parse --git-path index)" "$index"',
    'export GIT_INDEX_FILE="$index"', 'git add -A >&2', 'tree=$(git write-tree)', 'unset GIT_INDEX_FILE', 'left=$(git -c user.name=wz -c user.email=wz@localhost commit-tree "$tree" -p "$head" -m "What was not committed")',
    `git update-ref ${sh(r.out)} "$head"`, `git update-ref ${sh(r.left)} "$left"`, `git bundle create --quiet - ${sh(r.out)} ${sh(r.left)}`].join('\n');
}

// Takes what came out into the worktree: the commits move its branch, and what was not committed lies there as such. What comes out is not trusted: it is
// read as objects only, each of them checked. Nothing is changed if somebody else changed the worktree meanwhile.
async function takeBack({ id, branch, head, files, tree }, { place, bundle, settings, folder }) {
  const r = refs(id), file = path.join(folder, 'out.bundle'), lost = (message, hint = null) => new WzError(EXIT.outside, 'ISOLATION_RETURN', `The work of the session did not come out of the isolation: ${message}`, hint);
  if (!bundle.length || bundle.length > MOST) throw lost(bundle.length ? `it is larger than ${MOST / 1024 / 1024} MB` : 'nothing came');
  fs.writeFileSync(file, bundle, { mode: 0o600 });
  try { await git(['fetch', '--quiet', '--no-tags', '--no-write-fetch-head', '--recurse-submodules=no', '--', file, `+${r.out}:${r.out}`, `+${r.left}:${r.left}`], { cwd: place, set: { 'fetch.fsckObjects': 'true', 'transfer.fsckObjects': 'true' } }); } catch (e) { throw lost(e.message); }
  const [{ stdout: out }, { stdout: left }] = await Promise.all([r.out, r.left].map(x => git(['rev-parse', '--verify', `${x}^{commit}`], { cwd: place })));
  const kept = `It is kept under ${r.left}`, now = await git(['rev-parse', 'HEAD'], { cwd: place });
  if (now.stdout !== head || (await treeOf(place, settings)).tree !== tree) throw lost('the worktree was changed meanwhile', kept);
  const set = await guard(place, settings);
  await git(['read-tree', files], { cwd: place, set });
  await git(['update-index', '-q', '--refresh'], { cwd: place, set, accept: [0, 1] });
  try { await git(['read-tree', '-m', '-u', files, left], { cwd: place, set }); } catch (e) { await git(['read-tree', head], { cwd: place, set }); throw lost(e.message, kept); }
  await git(['update-ref', branch ? `refs/heads/${branch}` : 'HEAD', out, head], { cwd: place });
  await git(['read-tree', out], { cwd: place, set });
  await git(['update-index', '-q', '--refresh'], { cwd: place, set, accept: [0, 1] });
  await forget(place, id);
  return { commit: out };
}

module.exports = { pack, unpack, repack, takeBack, forget, sh };
