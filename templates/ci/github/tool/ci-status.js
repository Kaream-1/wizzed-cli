'use strict';
// Tells wz what GitHub says about a commit. In the profile: "ci": { "paths": [".github/**"], "status": ["wz:runtime", ".wizzed/tool/ci-status.js", "{commit}"] }
// It needs the program gh, signed in. Ends with 0 passed, 1 failed, 4 not finished, 5 not known.
const { execFileSync } = require('child_process');

const NAME = 'wizzed', GOOD = ['success', 'neutral', 'skipped'];

// Every check of the commit counts, not only that of Wizzed; but without that one nothing is proven. [{ name, status, conclusion }]
function judge(runs) {
  const own = runs.filter(r => r.name === NAME || r.name.startsWith(`${NAME} (`)), names = list => list.map(r => r.name).join(', ');
  const bad = runs.filter(r => r.status === 'completed' && !GOOD.includes(r.conclusion)), open = runs.filter(r => r.status !== 'completed');
  if (bad.length) return [1, `failed: ${names(bad)}`];
  if (open.length) return [4, `not finished: ${names(open)}`];
  if (!own.length) return [4, `no run of "${NAME}" yet`];
  const left = own.filter(r => r.conclusion !== 'success');
  return left.length ? [5, `did not run: ${names(left)}`] : [0, `passed: ${names(runs)}`];
}

function main(commit) {
  try {
    const text = execFileSync('gh', ['api', '--paginate', `repos/{owner}/{repo}/commits/${commit}/check-runs?per_page=100`, '--jq', '.check_runs[] | {name, status, conclusion} | tojson'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    return judge(text.split('\n').filter(Boolean).map(l => JSON.parse(l)));
  } catch (e) {
    if (e.code === 'ENOENT') return [5, 'the program gh was not found'];
    const why = String(e.stderr ?? '').trim();
    return [5, /No commit found/i.test(why) ? 'the commit is not on GitHub yet' : why.split(/\r?\n/).at(-1) || e.message];
  }
}

module.exports = { judge };
if (require.main === module) { const [code, message] = main(process.argv[2]); console.log(message); process.exitCode = code; }
