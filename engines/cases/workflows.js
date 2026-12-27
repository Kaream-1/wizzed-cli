'use strict';
// Workflows with planted weaknesses, one each, and sound ones. The answer: every planted weakness that was found.
const fs = require('fs'), path = require('path');
const wrapper = require('../wrappers/workflows.js');

const FIXED = 'actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1';
const flow = (on, steps, permissions = '{}') => `name: x\non: ${on}\npermissions: ${permissions}\nconcurrency: {group: x, cancel-in-progress: true}\njobs:\n  a:\n    name: a\n    runs-on: ubuntu-24.04\n    steps:\n${steps.map(s => `      - ${s}\n`).join('')}`;
const RUN = 'run: echo one';
const planted = {
  'unpinned-uses': flow('push', ['uses: someone/something@v1']),
  'template-injection': flow('issues', ['run: echo "${{ github.event.issue.title }}"']),
  'dangerous-triggers': flow('pull_request_target', [RUN]),
  'excessive-permissions': flow('push', [RUN], 'write-all'),
  'github-env': flow('workflow_run', ['run: cat from-outside >> "$GITHUB_ENV"']),
  'insecure-commands': flow('push', ['run: echo one\n        env: {ACTIONS_ALLOW_UNSECURE_COMMANDS: "true"}']),
};
const sound = { 'plain': flow('pull_request', [`uses: ${FIXED}\n        with: {persist-credentials: false}`, RUN]), 'by-hand': flow('workflow_dispatch', [RUN]) };

function look(run, folder) {
  const place = path.join(folder, 'flows'), workflows = path.join(place, '.github', 'workflows');
  fs.mkdirSync(workflows, { recursive: true });
  for (const [name, text] of Object.entries({ ...planted, ...sound })) fs.writeFileSync(path.join(workflows, `${name}.yml`), text);
  const all = wrapper.read(run(wrapper.words({ folder: place })), place), of = f => path.posix.basename(f.file, '.yml'), found = Object.keys(planted).filter(name => all.some(f => of(f) === name && f.rule === name));
  return { found, missed: Object.keys(planted).filter(p => !found.includes(p)), falseAlarms: all.filter(f => Object.hasOwn(sound, of(f))).map(f => `${of(f)}: ${f.rule}`) };
}

module.exports = { planted: Object.keys(planted), flows: { ...planted, ...sound }, look, find: (run, folder) => look(run, folder).found };
