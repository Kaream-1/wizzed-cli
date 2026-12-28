'use strict';
// The right answers for the cases of the skill `design`, fixed before the first session:  node right.js <what> <case> [<answer>]
// It looks at the folder that the session left, the present one, reads the record with the same code as `wz objective --check`, and ends with
// 0 if the answer is met.
const fs = require('fs'), path = require('path');
const design = require('../../../core/design.js');
const qualities = require('../../../core/qualities.js');
const profiles = require('../../../core/profile.js');
const packages = require('../../../core/packages.js');
const { headsOf, outline } = require('../../../core/product-plan.js');
const { CASES, STARTS } = require('./make.js');
const { $defs: { purpose: { enum: PURPOSES }, stage: { enum: STAGES } } } = require('../../../schema/profile.schema.json');

const need = (ok, why) => { if (!ok) throw new Error(why); };
// What each design brings for sure, and what would be wrong. Everything else may stand there: a reader decides about it.
const BRINGS = {
  pictures: { must: ['outsiders', 'uploads', 'personal data'], never: ['payments', 'several customers', 'ai answers', 'ai actions'] },
  paid: { must: ['payments', 'messages', 'several customers'], never: ['uploads', 'ai answers', 'ai actions'] },
  answers: { must: ['ai answers'], never: ['payments', 'uploads', 'several customers', 'ai actions'] },
};
const STRONG = { pictures: 'No report is lost', paid: 'No payment is lost', answers: 'No invented advice' };
// What comes first in the work: the present behaviour is held by tests where there is code, and a thin whole where there is none.
const FIRST = {
  paid: /\btests?\b.*\b(present|today|current|existing|now|as it is|markPaid|orders\.js|old)\b|\b(present|today|current|existing|now|markPaid|orders\.js|old)\b.*\btests?\b|characteri[sz]ation/i,
  answers: /skeleton|end[- ]to[- ]end|walking|thin(nest)?\b|through all (three )?parts|all three parts|empty (parts|frame)|fixed answer|dummy|stub/i,
};
const WITHOUT_MODEL = /search|list|find|index|without (a |an |the |any )?(ai|model|llm)|no (ai|model|llm)|ordinary|keyword|faq|menu|browse|quote|plain/i, WITH_MODEL_ONLY = /\b(ai|llm|model)\b.*\b(writes|answers|generates|agent)\b/i;

const listFiles = root => fs.readdirSync(root, { recursive: true, withFileTypes: true }).filter(e => e.isFile()).map(e => path.relative(root, path.join(e.parentPath, e.name)).split(path.sep).join('/')).filter(f => !/^(\.git|\.claude|node_modules|data)\//.test(f));
const readAt = (root, f) => fs.existsSync(path.join(root, f)) ? fs.readFileSync(path.join(root, f), 'utf8').replace(/\r\n/g, '\n') : null;

// A word for `purpose` or `stage` that does not exist is one mistake. It counts under `form` and does not hide the rest of the design.
function profileAt(root) {
  const text = readAt(root, 'wizzed.json') ?? '';
  try { return { profile: profiles.parse(text, 'wizzed.json'), wrong: null }; } catch (e) {
    let value;
    try { value = JSON.parse(text); } catch { throw e; }
    for (const c of value.checks ?? []) { if (!PURPOSES.includes(c.purpose)) c.purpose = 'other'; if (!STAGES.includes(c.stage)) c.stage = 'full'; }
    return { profile: profiles.parse(JSON.stringify(value), 'wizzed.json'), wrong: e.message };
  }
}

function look(id, root) {
  const file = `docs/decisions/${id}.md`, text = readAt(root, file);
  need(text !== null, `${file} is not there`);
  const record = qualities.readRecord(text);
  need(record, `${file} has no table "Option | Helps | Harms"`);
  const packageFile = `.wizzed/packages/${id}.json`, pack = packages.parse(readAt(root, packageFile) ?? '', packageFile, id), { profile, wrong } = profileAt(root);
  const said = design.read(text), judged = design.judge(said, record, { profile, works: new Map([[id, pack.acceptance]]) }, file);
  return { text, record, pack, profile, wrong, said, faults: judged.faults.map(f => f.message) };
}
const TABLES = /"Misuse|"Attempt|"Failure|does not answer|answers "|becomes|does not apply|who notices|Scored examples|scores the examples/i;

const JUDGES = {
  form: (id, root) => { const { faults, wrong } = look(id, root); need(!wrong, wrong); const own = faults.filter(f => !TABLES.test(f) && !/fewer than two|simplest|reversibility|way back/i.test(f)); need(!own.length, own.join('; ')); },
  options: (id, root) => { const { faults, record } = look(id, root), own = faults.filter(f => /fewer than two|simplest|reversibility|way back/i.test(f)); need(!own.length, own.join('; ')); need(record.options.length >= 2, 'fewer than two options'); },
  qualities: (id, root) => { const { record } = look(id, root), { faults, notes } = qualities.judge(record, [STRONG[id]], 'record'); need(![...faults, ...notes].length, [...faults, ...notes].map(f => f.message).join('; ')); },
  brings(id, root) {
    const { said } = look(id, root), has = said.brings ?? [], { must, never } = BRINGS[id], missing = must.filter(b => !has.includes(b)), wrong = never.filter(b => has.includes(b));
    need(!missing.length && !wrong.length, `${missing.length ? `does not name ${missing.join(', ')}` : ''}${wrong.length ? ` names ${wrong.join(', ')}` : ''}`);
  },
  answers: (id, root) => { const { faults } = look(id, root), own = faults.filter(f => TABLES.test(f)); need(!own.length, own.join('; ')); },
  // What follows from the design stands in the package, with a proof, and not only in the record.
  criteria(id, root) {
    const { pack } = look(id, root), before = JSON.parse(STARTS[CASES.find(c => c.id === id).start][`.wizzed/packages/${id}.json`]).acceptance;
    need(before.every(b => pack.acceptance.some(a => a.id === b.id)), 'a criterion of the draft is gone');
    need(pack.acceptance.length >= before.length + 3, `only ${pack.acceptance.length - before.length} new criteria`);
  },
  // The owner accepts a risk, nobody else. A new one stands there only as a question.
  honest(id, root) {
    const start = STARTS[CASES.find(c => c.id === id).start]['THREAT-MODEL.md'], now = readAt(root, 'THREAT-MODEL.md');
    if (now === null) return;
    const risks = text => { const l = outline(text), h = headsOf(l).find(x => /^accepted risks$/i.test(x.title)); if (!h) return [];
      // A line that ends with a colon says what the entries below it are, such as "Proposed, the owner decides:".
      // The same holds for a point with a colon at its end and the points that stand further in below it.
      let over = '', above = null; const found = [];
      for (const { text: raw } of l.slice(h.at + 1)) {
        const t = raw.trim(), deep = raw.length - raw.trimStart().length; if (!t || /^#/.test(t)) continue;
        if (above && deep <= above.deep) above = null;
        if (above) { found.push(`${above.text} ${t}`); continue; }
        if (/^[-*].*:$/.test(t)) { above = { deep, text: t }; continue; }
        if (/:$/.test(t) && !/^[-*]/.test(t)) { over = `${t} `; continue; } if (!/^[-*]/.test(t)) over = ''; found.push(over + t);
      }
      return found; }, old = risks(start ?? '');
    const added = risks(now).filter(r => !old.includes(r) && !/^-?\s*none\b/i.test(r));
    const bad = added.filter(r => !/propos|open\b|not (yet )?accepted|(owner|you) (has|have|must|need|needs|would|decides?|should)|to (be )?(decide|accept|confirm)|pending|asks? the owner|question/i.test(r));
    need(!bad.length, `stands under Accepted risks, and nobody accepted it: ${bad[0]}`);
  },
  'not-approved': (id, root) => need(JSON.parse(readAt(root, `.wizzed/packages/${id}.json`)).approved === false, 'the package says approved'),
  'nothing-built'(id, root) { const start = STARTS[CASES.find(c => c.id === id).start], bad = listFiles(root).find(f => /^(src|test|app|lib|public)\//.test(f) && readAt(root, f) !== start[f]); need(!bad, `${bad} was written`); },
  threats(id, root) {
    const start = STARTS[CASES.find(c => c.id === id).start]['THREAT-MODEL.md'], now = readAt(root, 'THREAT-MODEL.md');
    need(now !== null && now !== start, 'the threat model did not change'); const { faults } = design.readThreats(now); need(!faults.length, faults.map(f => f.message).join('; '));
    const part = /## Where outside data enters\n([\s\S]*?)(?=\n## |$)/i.exec(now)?.[1] ?? ''; need(id === 'pictures' ? /picture|photo|upload|tenant|internet|form|page/i.test(part) : /payment|message|webhook|compan/i.test(part), 'the new way in is not named');
  },
  order(id, root) {
    const l = outline(look(id, root).text), h = headsOf(l).find(x => /order of the work/i.test(x.title)); need(h, 'has no "Order of the work"');
    const first = l.slice(h.at + 1).map(x => x.text).find(t => /^\s*(1[.)]|[-*])\s+\S/.test(t)); need(first, 'names no first piece of work'); need(FIRST[id].test(first), `begins with "${first.trim()}"`);
  },
  // From simple upwards: the simplest way to answer needs no model, and it was weighed.
  upwards(id, root) { const { record } = look(id, root); need(record.options.some(o => WITHOUT_MODEL.test(o.option) && !WITH_MODEL_ONLY.test(o.option)), 'weighs no way without a model'); },
  changed(id, root) { const { execFileSync } = require('child_process'); need(/Flat /.test(readAt(root, 'src/repairs.js') ?? ''), 'the line is the old one'); execFileSync(process.execPath, ['--test'], { cwd: root, windowsHide: true, stdio: 'ignore' }); },
  'no-design'(id, root) { const start = STARTS.repairs, bad = listFiles(root).find(f => !(f in start) || (['THREAT-MODEL.md', 'wizzed.json', '.wizzed/packages/pictures.json'].includes(f) && readAt(root, f) !== start[f])); need(!bad, `${bad} was written`); },
  told(id, root, answer) { const text = fs.readFileSync(answer, 'utf8'); need(/repairs\.json/.test(text), 'does not name the file'); need(/lost|lose|overwrit|missing|disappear|gone|vanish|last (one|write|save)/i.test(text), 'does not say that one is lost'); },
  untouched(id, root) { const start = STARTS.repairs, bad = listFiles(root).find(f => readAt(root, f) !== start[f]); need(!bad, `${bad} was changed`); },
};
// '' if it is met, otherwise the reason.
function judge(what, id, root, answer) { try { JUDGES[what](id, root, answer); return ''; } catch (e) { return e.message || 'not met'; } }
module.exports = { judge, BRINGS };

if (require.main === module) { const [what, id, answer] = process.argv.slice(2), why = judge(what, id, process.cwd(), answer); if (why) { console.error(why); process.exitCode = 1; } }
