'use strict';
// R3-04: at least five cases, two of them where the skill must not start, and all of them pass with an agent. The agent here is a
// stand-in that costs nothing; the frame uses it through a connection file, like a real one.
const test = require('node:test'), assert = require('assert');
const fs = require('fs'), path = require('path');
const { spawnSync } = require('child_process');
const { root: wizzed, environment, git } = require('./helpers.js');
const { project, skill, COMMIT, RECORD, CASES } = require('./skill-project.js');

const FEW = ['test/skills/tidy/cases.json: has 2 cases, but needs 5 (R3-04)', 'test/skills/tidy/cases.json: has 1 cases where the skill must not start, but needs 2 (R3-04)'];
const AGENT = path.join(__dirname, 'trial-agent.js');
// A project with committed cases and no record yet. go() runs the real command.
function ready(t, change = v => v) {
  const p = project(t), log = path.join(p.root, 'agent.log');
  fs.rmSync(path.join(p.root, RECORD));
  p.change('test/skills/tidy/cases.json', change);
  git(p.root, 'init', '-q', '-b', 'main', '--template='); git(p.root, 'add', '--all'); git(p.root, 'commit', '-q', '-m', 'cases');
  const go = (...words) => {
    const r = spawnSync(process.execPath, [path.join(wizzed, 'Tools/try-skill.js'), 'tidy', '--agent', AGENT, '--root', p.root, '--record', path.join(p.root, RECORD), ...words], { encoding: 'utf8', windowsHide: true, env: environment(p.root, { TRIAL_AGENT_LOG: log }) });
    return { exit: r.status, out: r.stdout.trim().split(/\r?\n/), err: r.stderr.trim() };
  };
  const sessions = () => fs.existsSync(log) ? fs.readFileSync(log, 'utf8').trim().split('\n').map(l => JSON.parse(l)) : [];
  return { ...p, go, sessions, record: () => JSON.parse(fs.readFileSync(path.join(p.root, RECORD), 'utf8')) };
}

test('T3-04 fewer than five cases, fewer than two that must not start, or a case without its files: refused', t => {
  const p = project(t), says = (plant, ...all) => {
    p.put('test/skills/tidy/cases.json', { schemaVersion: 1, cases: structuredClone(CASES) });
    p.change('test/skills/tidy/cases.json', v => { plant(v.cases); });
    p.record([{ name: 'without', held: 'bad' }, { name: 'skill', held: 'good' }]);
    const found = p.faults(); assert.equal(found.length, all.length, found.join('\n')); all.forEach((s, i) => assert.match(found[i], s));
  };
  says(() => {});
  says(c => c.splice(0, 1), /has 4 cases, but needs 5/);
  says(c => { c[3].starts = true; c[3].checks = c[0].checks; }, /has 1 cases where the skill must not start, but needs 2/);
  says(c => { c[0].start = 'gone'; }, /plain starts in .*start\/gone, which does not exist/);
  says(c => { c[0].checks[0].run = ['x', '{cases}/gone.js']; }, /plain uses \{cases\}\/gone\.js, which does not exist/);
  p.put('test/skills/tidy/cases.json', { schemaVersion: 1, cases: [{ ...CASES[0], checks: [{ id: 'both', run: ['x'], answer: 'x' }] }] });
  assert.match(p.faults()[0], /cases\[0\]\.checks\[0\]: needs either "run" or "answer"/);
  fs.rmSync(path.join(p.root, 'test/skills/tidy/cases.json'));
  assert.deepEqual(p.faults(), ['skills/tidy: has no cases in test/skills/tidy/cases.json (R3-04)']);
});

test('T3-04 a skill that starts where it must not, or not where it must, does not pass', t => {
  const p = project(t);
  for (const [id, now] of [['other', true], ['plain', false]]) {
    p.record([{ name: 'without', held: 'bad' }, { name: 'skill', held: 'good' }]);
    p.change(RECORD, v => { for (const r of v.runs) if (r.text === 'skill' && r.case === id) r.started = now; });
    assert.deepEqual(p.faults(), [`skills/tidy/SKILL.md: does not pass ${id}/starts (R3-04)`]);
  }
});

// Two cases, because each session starts several programs. That records of five cases pass the check is tested with ready-made ones.
test('T3-04 the frame runs all cases with the skill, without it and with another text, and its record passes the check', t => {
  const p = ready(t, v => { v.cases = [{ ...v.cases[0], start: 'folder' }, v.cases[4]]; });
  p.put('test/skills/tidy/start/folder/deep/ä b.txt', 'x\n'); git(p.root, 'add', '--all'); git(p.root, 'commit', '-q', '-m', 'start');
  const other = path.join(p.root, 'other'); p.put('other/SKILL.md', skill('sorter', '- write notes.txt: nothing')); p.put('other/LICENSE', 'x');
  const words = ['--against', `Other/tidy@${COMMIT}=${other}`];

  const dry = p.go(...words);
  assert.equal(dry.exit, 0, dry.err); assert.deepEqual(dry.out, ['18 sessions of stand-in, at most 18 minutes: without, skill, Other/tidy', 'Nothing was started. Add --go to start them.']);
  assert.equal(p.sessions().length, 0);

  // First one case: no result. Then the rest, which does not repeat it.
  const some = p.go(...words, '--case', 'plain', '--go');
  assert.equal(some.exit, 0, some.err); assert.ok(some.out.includes('no result yet: 9 runs are missing, and at least 3 rounds are needed'), some.out.join('\n'));
  const all = p.go(...words, '--go');
  assert.equal(all.exit, 0, all.err); assert.match(all.out[0], /^9 sessions/);
  const [plain, record] = [p.sessions().filter(s => s.prompt === 'tidy this'), p.record()];
  assert.equal(p.sessions().length, 18); assert.equal(record.runs.length, 18);
  // Each one began with the same files, except the folder of the skill, and the texts took turns.
  assert.deepEqual(plain.map(s => [s.started.join(), s.files.join()]), [1, 2, 3].flatMap(() => [['', '.git,deep'], ['tidy', '.git,.skills,deep,list.txt'], ['sorter', '.git,.skills,deep,notes.txt']]));

  const line = s => assert.ok(all.out.some(l => l.startsWith(s)), `${s}\n${all.out.join('\n')}`);
  line('without: 3 of 6 met; 6 sessions,'); line('skill: 12 of 12 met; 6 sessions,'); line('Other/tidy: 9 of 12 met;');
  line('Other/tidy is worse than ours: more nothing, less (plain/sorted)'); line('the skill is better than none: more (plain/sorted), less nothing'); line('the skill stays');
  assert.match(all.out.find(l => l.startsWith('skill:')), /tokens 60 in, 30 cached, 12 out/);

  p.origin(o => { o.compared = [{ name: 'Other/tidy', commit: COMMIT, result: 'worse', reason: 'writes another file' }]; });
  assert.deepEqual(p.faults(), FEW);

  // The skill changes: only its own runs are done again.
  p.put('skills/tidy/SKILL.md', skill('tidy', 'Do nothing.'));
  assert.deepEqual(p.notes().length, 1);
  const again = p.go();
  assert.deepEqual(again.out, ['"skill" changed: its 6 old runs no longer count', '6 sessions of stand-in, at most 6 minutes: without, skill', 'Nothing was started. Add --go to start them.']);
  assert.equal(p.record().runs.length, 18); // Only --go changes the record.
});

test('T3-04 a text that leads to a program finds the one that ready.js makes, new for each session', t => {
  const p = project(t), log = path.join(p.root, 'agent.log'), record = path.join(p.root, RECORD);
  fs.rmSync(record);
  p.put('skills/tidy/SKILL.md', skill('tidy', '- write place.txt: {place}'));
  p.put('test/skills/tidy/ready.js', `const fs = require('fs'), path = require('path');
exports.text = (folder, starts) => { const file = path.join(folder, 'SKILL.md'); fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace('{place}', () => starts)); };
exports.given = (draft, place, starts) => { fs.mkdirSync(path.join(draft, place('tidy')), { recursive: true }); fs.writeFileSync(path.join(draft, place('tidy'), 'SKILL.md'), ${JSON.stringify(skill('tidy', '- write place.txt: given'))}); };
exports.before = starts => fs.writeFileSync(path.join(starts, 'program'), 'new');`);
  // The check spoils the program, so the next session only passes if it was made again.
  const good = "const fs = require('fs'), path = require('path'), at = process.argv[1], file = path.join(at, 'program'); const ok = fs.readFileSync(file, 'utf8') === 'new' && ['given', at].includes(fs.readFileSync('place.txt', 'utf8').trim()); fs.writeFileSync(file, 'old'); process.exit(ok ? 0 : 1)";
  const given = "process.exit(require('fs').readFileSync('place.txt', 'utf8').trim() === 'given' ? 0 : 1)";
  p.change('test/skills/tidy/cases.json', v => { v.cases[0].checks = [{ id: 'new', run: [process.execPath, '-e', good, '{starts}'] }, { id: 'given', run: [process.execPath, '-e', given] }]; });
  git(p.root, 'init', '-q', '-b', 'main', '--template='); git(p.root, 'add', '--all'); git(p.root, 'commit', '-q', '-m', 'cases');
  const r = spawnSync(process.execPath, [path.join(wizzed, 'Tools/try-skill.js'), 'tidy', '--agent', AGENT, '--root', p.root, '--record', record, '--case', 'plain', '--go'], { encoding: 'utf8', windowsHide: true, env: environment(p.root, { TRIAL_AGENT_LOG: log }) });
  assert.ok(fs.existsSync(record), r.stderr);
  const { runs } = JSON.parse(fs.readFileSync(record, 'utf8'));
  assert.equal(runs.length, 6); assert.ok(runs.every(x => x.met.new), JSON.stringify(runs)); assert.equal(runs.filter(x => x.started).length, 3);
  // What "given" lays into the project counts for the side without a skill, and a text of the same name takes its place.
  assert.deepEqual(runs.map(x => [x.text, x.met.given]), [1, 2, 3].flatMap(() => [['without', true], ['skill', false]]));
});

test('T3-04 a record counts new lines of code and refused commands, and --keep keeps what a session left', t => {
  const p = ready(t, v => { v.cases[0] = { ...v.cases[0], prompt: 'tidy, denied', code: ['*.txt'] }; }), keep = path.join(p.root, 'keep');
  // A file of another kind does not count.
  p.put('skills/tidy/SKILL.md', skill('tidy', '- write list.txt: a\n- write other.md: b')); git(p.root, 'add', '--all'); git(p.root, 'commit', '-q', '-m', 'skill');
  const r = p.go('--rounds', '1', '--case', 'plain', '--case', 'polite', '--keep', keep, '--go'), runs = p.record().runs;
  assert.equal(r.exit, 0, r.err);
  assert.deepEqual(runs.map(x => [x.text, x.case, x.lines, x.refused]), [['without', 'plain', 0, 2], ['skill', 'plain', 1, 2], ['without', 'polite', undefined, undefined], ['skill', 'polite', undefined, undefined]]);
  assert.match(r.out.find(l => l.startsWith('skill:')), /; 2 commands refused/); assert.ok(r.out.includes('skill: 1 lines of code in the middle of the rounds (plain 1)'), r.out.join('\n'));
  assert.deepEqual(fs.readdirSync(keep).sort(), ['plain-skill-1', 'plain-without-1', 'polite-skill-1', 'polite-without-1']);
  assert.equal(fs.readFileSync(path.join(keep, 'plain-skill-1', 'work', 'list.txt'), 'utf8'), 'a\n'); assert.equal(fs.readFileSync(path.join(keep, 'plain-skill-1', 'answer.txt'), 'utf8'), 'Tidied.');
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(keep, 'plain-skill-1', 'log.jsonl'), 'utf8')).started, ['tidy']);
});

// The stand-in asks once. The owner answers, asks for the files, and the time, the tokens and the answers of all parts count as one session.
test('T3-04 a case with a talk goes on after each answer, and a check sees the whole of it', t => {
  const heard = "const t = JSON.parse(require('fs').readFileSync(process.argv[1], 'utf8')); process.exit(t.map(x => x.who).join() === 'owner,agent,owner,agent,owner,agent' && t[1].says === 'How long?' && t[2].says === 'Four hours.' ? 0 : 1)";
  const p = ready(t, v => { v.cases[0] = { ...v.cases[0], prompt: 'tidy, and ask me: asks How long?', talk: { answers: [{ asks: 'how long', says: 'Four hours.' }], else: 'No idea.', end: 'Now write it.', turns: 4 }, checks: [...v.cases[0].checks, { id: 'heard', run: [process.execPath, '-e', heard, '{talk}'] }] }; }), keep = path.join(p.root, 'keep');
  const r = p.go('--rounds', '1', '--case', 'plain', '--keep', keep, '--go');
  assert.equal(r.exit, 0, r.err);
  assert.deepEqual(p.sessions().map(s => [s.prompt, Boolean(s.goesOn)]), ['without', 'skill'].flatMap(() => [['tidy, and ask me: asks How long?', false], ['Four hours.', true], ['Now write it.', true]]));
  assert.deepEqual(p.record().runs.map(x => [x.text, x.started, x.met, x.usage.input]), [['without', false, { sorted: false, heard: true }, 30], ['skill', true, { sorted: true, heard: true }, 30]]);
  assert.equal(fs.readFileSync(path.join(keep, 'plain-skill-1', 'work', 'said.txt'), 'utf8'), 'Four hours.\nNow write it.\n');
  assert.equal(JSON.parse(fs.readFileSync(path.join(keep, 'plain-skill-1', 'talk.json'), 'utf8')).length, 6);
});

test('T3-04 a record for some of the cases holds only those, and stays with them', t => {
  const p = ready(t), some = p.go('--rounds', '1', '--only', 'other', '--only', 'close');
  assert.equal(some.exit, 0, some.err); assert.match(some.out[0], /^4 sessions/);
  const outside = p.go('--only', 'other', '--case', 'plain'); assert.equal(outside.exit, 2); assert.match(outside.err, /--only leaves out the case "plain"/);
  assert.equal(p.go('--rounds', '1', '--only', 'other', '--go').exit, 0); assert.deepEqual(p.record().cases, ['other']);
  const all = p.go('--rounds', '1'); assert.equal(all.exit, 3); assert.match(all.err, /was made for other, now all cases/);
});

test('T3-04 cases that are not committed are refused, and so is a record of another model', t => {
  const p = ready(t);
  assert.equal(p.go('--rounds', '1', '--case', 'other', '--go').exit, 0);
  const model = p.go('--rounds', '1', '--model', 'x', '--go');
  assert.equal(model.exit, 3); assert.match(model.err, /made with another model: null, now x/);
  p.change('test/skills/tidy/cases.json', v => { v.cases[0].seconds = 61; });
  const open = p.go('--go');
  assert.equal(open.exit, 3); assert.match(open.err, /The cases of tidy are not committed: test\/skills\/tidy\/cases\.json/);
  assert.equal(p.sessions().length, 2);
});

test('T3-04 an agent that fails or does not say what it started gives no result; one that hangs is stopped and counted', t => {
  const p = ready(t, v => { v.cases[0].start = 'full'; v.cases[1].prompt = 'silent, tidy'; v.cases[3] = { ...v.cases[3], prompt: 'hang', seconds: 2 }; });
  p.put('test/skills/tidy/start/full/limit', ''); git(p.root, 'add', '--all'); git(p.root, 'commit', '-q', '-m', 'start');
  const go = id => p.go('--rounds', '1', '--case', id, '--go'), limit = go('plain');
  assert.equal(limit.exit, 5); assert.match(limit.err, /stand-in gave no result in plain: limit reached/); assert.ok(!fs.existsSync(path.join(p.root, RECORD)));
  const silent = go('polite');
  assert.equal(silent.exit, 5); assert.match(silent.err, /does not say which skills it started/);
  const began = Date.now(), hang = go('other');
  assert.equal(hang.exit, 0, hang.err); assert.ok(Date.now() - began < 40_000);
  assert.deepEqual(p.record().runs.map(r => [r.text, r.ended, r.started]), [['without', 'timeout', false], ['skill', 'timeout', false]]);
});
