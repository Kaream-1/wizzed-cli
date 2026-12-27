'use strict';
// A new copy of a valid profile, close to the example of Spec 01, section 5.1, with every optional field.
module.exports = () => ({
  schemaVersion: 1,
  project: 'example-tool',
  targetBranch: 'main',
  components: [
    { id: 'app', path: '.', kind: 'desktop tool', runsOn: ['windows'], packs: [], familiar: true },
    { id: 'notes', path: 'docs', kind: 'texts', runsOn: [], packs: [], familiar: true,
      checksLeftOut: [{ purpose: 'safe', reason: 'Text only, nothing runs' }],
      documentsLeftOut: [{ kind: 'operate', reason: 'Runs only when a person starts it' }] },
  ],
  facts: { personalData: 'no', money: 'no', health: 'no', safety: 'no', regulated: 'unknown', tenants: 'one', irreversible: 'no' },
  factPaths: { personalData: [] },
  needs: { node: { probe: ['node', '--version'], match: '^v24\\.' } },
  checks: [
    { id: 'unit', purpose: 'behaves', run: ['npm', 'test'], cwd: '.', when: ['**'], needs: ['node'], stage: 'fast', timeoutSeconds: 600 },
  ],
  tests: { paths: ['test/**'], skipMarkers: ['.skip('], limitFiles: [] },
  classes: { careful: [], protected: ['migrations/**'] },
  ci: { paths: ['.github/**'], status: null },
  limits: { undecided: 3, failedAttempts: 2 },
  rules: { read: ['AGENTS.md'], stricter: [] },
  priority: 50,
  impact: { engine: 'own', needs: ['node'], update: ['node', 'update.js'], ask: ['node', 'ask.js'], timeoutSeconds: 300 },
  documents: [{ kinds: ['start', 'use'], components: ['app'], paths: ['README.md', 'docs/guide/**'] }],
  entryPoints: ['node', 'tools/list-entry-points.js'],
});
