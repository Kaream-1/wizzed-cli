'use strict';
// What a session did, as counted facts for the journal (R4-32): no conversation, no output and no complete command line. What the agent does not
// report is "unavailable". Which files changed, Git says; the report of the agent is only compared with it.
const path = require('path');
const { git } = require('./git.js');
const { locate } = require('./process.js');

const UNKNOWN = 'unavailable', MOST = 200, CHANGE = { A: 'created', D: 'deleted' };
const PASSED_BY = /^(cd|pushd|popd|set|export|source|echo|env|time|\.|&|\$.*|#.*)$/i;

// The name of the program that a command line starts. Only one that is on the search path is written down, so that a secret never looks like a name.
function nameOf(text) {
  for (const part of text.split(/&&|\|\||[;|\n]/)) {
    const [, a, b, c] = part.trim().match(/^(?:\w+=(?:"[^"]*"|'[^']*'|\S*)\s+)*(?:"([^"]*)"|'([^']*)'|(\S+))/) ?? [], word = a ?? b ?? c;
    if (!word || PASSED_BY.test(word) || /^\w+=/.test(word)) continue;
    const name = word.split(/[\\/]/).at(-1).replace(/\.(exe|cmd|bat|com)$/i, '');
    try { locate([name], { cwd: path.parse(process.cwd()).root }); return name; } catch { return 'other'; }
  }
  return 'other';
}

const shortened = (list, name) => ({ [name]: list.slice(0, MOST), ...(list.length > MOST && { [`${name}More`]: list.length - MOST }) });

// `said`: from the adapter, or null. `tree`: what lay in the worktree `place` at the end, or null. `from`: the commit where the session began.
async function of(said, { root, place, from, tree, profile }) {
  let files = null;
  if (tree) {
    const parts = (await git(['diff-tree', '-r', '-z', '--no-renames', '--name-status', from, tree], { cwd: root })).stdout.split('\0').filter(Boolean);
    files = parts.flatMap((state, i) => i % 2 ? [] : [{ path: parts[i + 1], change: CHANGE[state] ?? 'changed' }]);
  }
  // What the agent says it wrote and Git does not show: taken back, ignored, or outside of the worktree.
  const inside = file => { const way = path.relative(place, path.resolve(place, file)).split(path.sep).join('/'); return way.startsWith('..') || path.isAbsolute(way) ? 'outside of the worktree' : way; };
  const unconfirmed = !said || !files ? null : [...new Set(said.files.map(inside))].filter(f => !files.some(x => x.path === f));
  const programs = said?.programs.map(({ text, exitCode }) => {
    const check = profile.checks.find(c => text.includes(c.run.join(' ')));
    return { name: nameOf(check ? `"${check.run[0]}"` : text), check: check?.id ?? null, exitCode: exitCode ?? UNKNOWN };
  });
  return {
    ...(files ? shortened(files, 'files') : { files: UNKNOWN }), ...(unconfirmed ? shortened(unconfirmed, 'unconfirmed') : { unconfirmed: UNKNOWN }), ...(programs ? shortened(programs, 'programs') : { programs: UNKNOWN }),
    refused: said?.refused ?? UNKNOWN, contextPercent: said?.contextPercent ?? UNKNOWN, compactions: said?.compactions ?? UNKNOWN,
  };
}

module.exports = { UNKNOWN, nameOf, of };
