'use strict';
// A small, right product plan for the tests of WP3.11: two phases, side by side work over both, one open decision. Each test changes one thing.
const { read, writeIndex } = require('../core/product-plan.js');

const SCOPE = 'docs/plan/scope', SPEC = 'docs/plan/specification', INDEX = 'docs/plan/requirements.md';
const PROFILE = { facts: {}, factPaths: {} };
const row = cells => `| ${cells.join(' | ')} |`, table = (head, rows) => [row(head), `|${head.map(() => '---').join('|')}|`, ...rows.map(row)].join('\n');

// Requirement: [id, scope item, text, source, test]. Package: [id, step, needs, size, text, requirements]. Decision: [id, text, answer, what waits].
const model = () => ({
  phases: {
    1: { items: [['S1-1', 'Keeping notes'], ['S1-2', 'Finding notes']],
      requirements: [['R1-01', 'S1-1', 'A note is kept after the program ends', 'stated', 'Write, restart, read'], ['R1-02', 'S1-1', 'A damaged file is named and never overwritten', 'proposed', 'Damage a file'], ['R1-03', 'S1-2', 'A word finds every note that holds it', 'stated', 'Search in a sample']],
      packages: [['WP1.01', 1, '– (the first of all)', 'S', 'Store', 'R1-01'], ['WP1.02', 2, '01', 'S', 'Damage', 'R1-02'], ['WP1.03', 2, '01', 'M', 'Search', 'R1-03']], limits: 'Only one person' },
    2: { items: [['S2-1', 'Sharing notes']],
      requirements: [['R2-01', 'S2-1', 'Another person reads a shared note', 'agreed', 'Two accounts'], ['R2-02', 'S2-1', 'A share can be taken back; it waits for O1', 'open', 'Take it back, then read']],
      packages: [['WP2.01', 1, 'WP1.01', 'M', 'Share', 'R2-01'], ['WP2.02', 2, '01, O1', 'S', 'Take back', 'R2-02']], limits: 'No groups' },
  },
  decisions: [['O1', 'Who may take a share back?', 'Recommended: only its owner', 'R2-02, WP2.02']],
  assumptions: [['A1', 'One file is fast enough', 'WP1.01 tests it']],
  proposed: [],
  strengths: [['No note is lost', 'check:unit']], weaker: 'The speed of the search',
});

const part = (title, text) => `## ${title}\n${text}\n`;
// The texts of the plan: file → text
function texts(m) {
  const found = {
    [`${SCOPE}/index.md`]: ['# Notes\n', part('Strengths', `${table(['It must be especially good at', 'Number or proof'], m.strengths)}\n\nMay be weaker: ${m.weaker}`), part('Phases', 'Phase 1 keeps notes, phase 2 shares them.'), part('Decisions only the owner can make', table(['ID', 'Decision', 'Answer', 'What waits for it'], m.decisions)), part('Proposed changes', m.proposed.length ? table(['Row', 'What', 'Why', 'Effect'], m.proposed) : 'None.')].join('\n'),
    [`${SPEC}/architecture.md`]: ['# Architecture\n', part('Parts', 'One store and one window.'), part('Assumptions', table(['ID', 'Assumption', 'Tested by'], m.assumptions))].join('\n'),
  };
  for (const [n, p] of Object.entries(m.phases)) {
    found[`${SCOPE}/phase-0${n}-sample.md`] = [`# Phase ${n}\n`, part('Objective', 'Say what a person can do then.'), part('Problems solved', 'Notes are lost.'), part('In scope', table(['ID', 'Item'], p.items)), part('Out of scope', p.limits), part('Entry', 'No gate.'), part('Finished when', 'Every test passes.'), part('Deliverables', 'The program.'),
      part('Limits to be honest about', 'None known.'), part('Owner decisions', 'See the index.'), part('What the next phase receives', 'A store.')].join('\n');
    found[`${SPEC}/phase-0${n}-sample.md`] = [`# Phase ${n}\n`, part('1. Brief', 'See the scope.'), part('2. Requirements', table(['ID', 'Scope', 'Requirement', 'Source', 'Test'], p.requirements)), part('3. Formats and behaviour', 'A note is plain text (section 2).'), part('4. Failure behaviour', 'Name the file.'),
      part('5. Work packages', table(['Package', 'Step', 'Needs', 'Size', 'Build', 'Done when'], p.packages)), part('6. Acceptance', 'The tests pass.'), part('7. Risks', 'None known.'), part('8. Open values', 'None.')].join('\n');
  }
  return found;
}
const viewOf = files => ({ files: Object.keys(files), read: async list => new Map(list.filter(f => f in files).map(f => [f, files[f]])) });

// `change` alters the model, `edit` the finished texts. → { files, plan, view }, with an index that fits to the changed plan
async function build(change = () => {}, edit = () => {}, { index = true } = {}) {
  const m = model(); change(m);
  const files = texts(m); edit(files);
  if (index) { const first = await read(viewOf(files), PROFILE); if (first) files[INDEX] = writeIndex(first); }
  return { files, view: viewOf(files), plan: await read(viewOf(files), PROFILE) };
}

module.exports = { model, texts, build, viewOf, table, PROFILE, SCOPE, SPEC, INDEX };
