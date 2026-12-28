'use strict';
// R3-59: the examples of the guide are used as they stand there. In a new project every one is accepted by the command that the guide names.
const test = require('node:test'), assert = require('assert');
const fs = require('fs'), path = require('path');
const { root, tempFolder, git, wz } = require('./helpers.js');
const { acceptBans } = require('./fake-agent.js');

const text = fs.readFileSync(path.join(root, 'skills', 'wizzed', 'guide', 'create.md'), 'utf8').replaceAll('\r\n', '\n');
const example = kind => JSON.parse(text.match(new RegExp(`\`\`\`json ${kind.replace('.', '\\.')}\\n([\\s\\S]*?)\`\`\``))[1]);

test('T3-59 a project made from the examples alone passes the checks that the guide names', t => {
  const home = tempFolder(t), cwd = tempFolder(t);
  acceptBans(home, []); // As on a device whose owner has looked at them.
  const put = (file, value) => { const place = path.join(cwd, file); fs.mkdirSync(path.dirname(place), { recursive: true }); fs.writeFileSync(place, typeof value === 'string' ? value : `${JSON.stringify(value, null, 1)}\n`); };
  const ask = (...words) => { const r = wz([...words, '--json'], { cwd, home, env: { WZ_SESSION: 'driver', WZ_AGENT: 'some-agent' } }), value = JSON.parse(r.stdout); return { ...value, said: [...value.errors, ...value.warnings].map(e => `${e.code}: ${e.message}`).join('\n') }; };
  const passes = (...words) => { const r = ask(...words); assert.equal(r.exitCode, 0, `${words.join(' ')}\n${r.said}`); return r; };
  const profile = example('profile'), pack = example('package'), contract = example('contract'), plan = example('plan'), face = example('interface');
  git(cwd, 'init', '-q', '-b', 'main', '--template='); git(cwd, 'config', 'wizzed.targetBranch', 'main');
  put('README.md', '# Booking\n'); put('AGENTS.md', fs.readFileSync(path.join(root, 'templates', 'agents-block.md'), 'utf8')); put('api/index.js', ''); put('src/bookings/list.js', '');
  put('test/one.test.js', "require('node:test')('works', () => {});\n");
  git(cwd, 'add', '--all'); git(cwd, 'commit', '-q', '-m', 'start');
  assert.match(ask('profile').said, /^NO_PROFILE/);

  // The profile, first alone and then with one more check.
  put('wizzed.json', profile); git(cwd, 'add', '--all'); git(cwd, 'commit', '-q', '-m', 'profile');
  passes('profile', '--check');
  put('wizzed.json', { ...profile, checks: [...profile.checks, example('profile.checks')] }); git(cwd, 'add', '--all'); git(cwd, 'commit', '-q', '-m', 'check');
  passes('profile', '--check');

  put(`.wizzed/packages/${pack.id}.json`, { ...pack, approved: true });
  put('.wizzed/goals.json', example('goals')); put('.wizzed/intake.json', example('intake')); put('third-party.json', example('third-party')); put('src/vendor/tiny-date/index.js', '');
  const expert = example('pack'), fact = example('finding');
  put(`.agents/skills/${expert.id}/pack.json`, expert); put(`.agents/skills/${expert.id}/SKILL.md`, `---\nname: ${expert.id}\ndescription: Days and weeks.\n---\n`); put(`.wizzed/findings/${fact.id}.json`, fact);
  const known = JSON.parse(fs.readFileSync(path.join(cwd, 'wizzed.json'), 'utf8')); known.components[0].packs = [expert.id]; put('wizzed.json', known);
  put(face.definition, '# Bookings\n'); put(face.examples[0].file, '{}\n'); put(`contracts/${face.name}.json`, face);
  put(`.wizzed/objectives/${contract.id}/contract.json`, contract);
  git(cwd, 'add', '--all'); git(cwd, 'commit', '-q', '-m', 'one of each');
  passes('profile', '--check');
  assert.deepEqual(require('../core/findings.js').parse(JSON.stringify(fact), 'finding', fact.id).id, fact.id);
  assert.match(ask('profile', '--gaps').said + JSON.stringify(ask('profile', '--gaps').data), new RegExp(expert.id));
  const state = passes('state', pack.id).data.packages;
  assert.deepEqual(state.map(p => [p.package, p.finished]), [[pack.id, false]]);
  assert.equal(passes('run', pack.id, '--dry').data.package, pack.id);

  git(cwd, 'switch', '-q', '-c', 'draft-of-a-plan'); // Never wz/obj/<id>: that branch belongs to wz.
  put(`.wizzed/objectives/${contract.id}/plan.json`, { ...plan, contractCommit: git(cwd, 'rev-parse', 'main') });
  git(cwd, 'add', '--all'); git(cwd, 'commit', '-q', '-m', 'plan');
  const checked = passes('objective', '--check', contract.id);
  assert.ok(!/INVALID|NO_GOAL|MISFIT|PLAN_/.test(checked.said), checked.said);
  git(cwd, 'switch', '-q', 'main');

  // The settings of the device, without the address of the example: nobody answers there.
  const { coordination, ...device } = example('config');
  assert.match(coordination.repository, /^https:/);
  fs.mkdirSync(path.join(home, '.wizzed'), { recursive: true }); fs.writeFileSync(path.join(home, '.wizzed', 'config.json'), JSON.stringify(device));
  const claim = passes('claim', pack.id).data.claim;
  assert.equal(claim.device, device.device); assert.equal(claim.session, 'driver');
});
