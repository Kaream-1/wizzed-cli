'use strict';
// A decision that a rule keeps (Spec 03, section 7.1; R3-31). A project calls it as a check: ["wz:decision-rules", "rules/page.yml", …]. The
// engine "rules" finds the places. What it does not do by itself is done here: a comment does not switch a rule off, each place that is
// found fails whatever weight the rule gives it, and a rule that looked at no file says so.
const fs = require('fs'), os = require('os'), path = require('path');
const { EXIT, WzError } = require('./envelope.js');
const { capture } = require('./process.js');
const engines = require('./engines.js');
const wrapper = require('../engines/wrappers/rules.js');

const TIME = 120_000;

async function ask(rule, cwd) {
  const { words, env } = await engines.command([`${engines.PREFIX}rules`, ...wrapper.words({ rule })], process.env), r = await capture(words, { cwd, env, timeout: TIME });
  try { if (![0, 1].includes(r.exitCode)) throw new Error(r.stderr.trim() || 'it did not end in time'); return wrapper.read(r); }
  catch (e) { throw new WzError(EXIT.wrongUse, 'RULE_UNREADABLE', `${path.basename(rule)} could not be tried: ${e.message}`); }
}

// The files with a comment that silences a rule, as copies in which it silences nothing. Null if there are none.
async function unmuted(cwd) {
  const r = await capture(['git', 'grep', '-l', '-z', '--untracked', '-F', '-e', wrapper.MUTE], { cwd, env: process.env, timeout: TIME });
  if (r.exitCode === 1) return null;
  if (r.exitCode !== 0) throw new WzError(EXIT.outside, 'GIT_FAILED', `Git could not look for comments that silence a rule: ${r.stderr.trim()}`);
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'wz-rules-'));
  for (const f of r.stdout.split('\0').filter(Boolean)) {
    fs.mkdirSync(path.dirname(path.join(folder, f)), { recursive: true });
    fs.writeFileSync(path.join(folder, f), wrapper.unmuted(fs.readFileSync(path.join(cwd, f), 'utf8')));
  }
  return folder;
}

// For each rule { rule, looked, found: [{ file, line, rule, text, muted }] }
async function look(rules, cwd) {
  const copies = await unmuted(cwd), key = f => `${f.file}:${f.line}:${f.rule}`;
  try {
    const all = [];
    for (const rule of rules) {
      const at = path.resolve(cwd, rule), { looked, found } = await ask(at, cwd), open = new Set(found.map(key));
      const hidden = copies ? (await ask(at, copies)).found.filter(f => !open.has(key(f))).map(f => ({ ...f, muted: true })) : [];
      all.push({ rule, looked, found: [...found, ...hidden] });
    }
    return all;
  } finally { if (copies) fs.rmSync(copies, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); }
}

const lines = all => all.flatMap(({ rule, looked, found }) => [
  `${rule}: ${found.length ? `${found.length} against it` : looked ? `kept, in ${looked} files` : 'it looked at no file. Is the path under "files" right?'}`,
  ...found.map(f => `  ${f.file}:${f.line}: ${f.text || `against ${f.rule}, which has no message that says what is right`}${f.muted ? ' (a comment does not switch this rule off)' : ''}`),
]);

async function main(rules, cwd = process.cwd()) {
  try {
    if (!rules.length || rules.some(r => r.startsWith('-'))) throw new WzError(EXIT.wrongUse, 'WRONG_USE', 'Name the files with the rules: ["wz:decision-rules", "rules/page.yml"]');
    for (const r of rules) if (!fs.existsSync(path.resolve(cwd, r))) throw new WzError(EXIT.wrongUse, 'WRONG_USE', `${r} is not there`);
    const all = await look(rules, cwd);
    console.log(lines(all).join('\n'));
    return all.some(r => r.found.length) ? EXIT.problems : EXIT.done;
  } catch (e) { if (!(e instanceof WzError)) throw e; console.error(e.message); return e.exitCode; }
}
if (require.main === module) main(process.argv.slice(2)).then(code => { process.exitCode = code; });

module.exports = { look, lines, main };
