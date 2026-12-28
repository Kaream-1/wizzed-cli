# 32. Early warning for sessions started by hand, and the continuity suite

28 December 2026, work package WP2.13 (R4-35, R4-36, assumption A11). The specification stays the source. It builds on [0021](0021-checkpoints.md) and [0027](0027-guide.md).

## Interfaces that later packages build on
| Part | Offers | Rule |
|---|---|---|
| `core/early-warning.js` | `start(folder)`, `edit(files)`, `ROOM`, the command `wz early` | Knows no agent. `start` gives the text for a session or null, `edit` gives the reason for a refusal or null |
| `adapters/<id>/index.js` | `early`: `settings()` → `{ file, text }`, `read(event)` → `{ kind: 'start', folder }`, `{ kind: 'edit', files }` or null, `answer(kind, text)` | An adapter without it gives `NO_EARLY_WARNING`. The names of events and tools stand only here |
| `core/resume.js` | `shownState` | `wz state` and the early warning show the same data |
| `core/packet.js` | `limit` in `build` | A shorter packet where an agent takes only a short text |
| `test/continuity/` | `cases.js`, `stage.js`, `suite.js` with `look`, `try.js` | The same sixteen states for `wz` in every round of tests, and for real sessions by hand |

## Decisions
- **A warning, no lock.** What holds is the recovery gate (R4-29): without a claim nothing is proven, so nothing becomes ready. The test shows it with the entry, with one that crashes and without one.
- **The entry stands in the settings of the project,** not in those of the person. So another project notices nothing, and everybody who works on the project gets the same.
- **`wz` prints the entry and never writes it.** Settings of an agent belong to the person.
- **A fault of `wz` stops nobody.** For the first agent the exit code 2 stops a tool, and an older `wz` answers an unknown command with 2. The line in the settings turns every fault into 1, which only shows a notice. Without `wz` on the device it is silent.
- **A state that cannot be worked out is told.** In a project that joined, silence would look as if all were well.
- **Proven is not merged.** The text for a session names such a package on a line of its own, with its branch. Whoever goes on from the target branch does not have this work. The suite showed that the text called it finished before.
- **At most 9,500 characters.** The agent puts a longer text than 10,000 into a file, which a session may not open. The state comes first, then the packet of the package that is held on the branch.
- **Any claim on the branch allows the edit.** The name of the session is not compared: a session started by hand has none that `wz` knows.
- **Free without a claim** are drafts of packages, the profile, `docs/changes`, `docs/plan`, the current description, files that Git ignores and files outside of the project. They come before a claim or are no part of the work.
- **A session of `wz` gets nothing from it.** It has its packet already.
- **The text writes out its first command,** and says so when the session has its name already. In the pilots with real sessions the agent typed `wz` alone, which is not on the search path, and put variables before a command, which it is often refused.
- **A repair counts on its branch.** When wrong work of a package is on the target branch, and somebody repairs and proves it on a branch, the state shows the package as `verified` there, and as not merged. Before, it went on to judge the target branch and called the new proof outdated, and `wz state --verify` could not help. The branch must hold every commit of the target branch that touches these files. So work that arrived by a squash and was broken later stays `out_of_date`. Real sessions found this fault, see below.
- **A proof holds only for what the package asked for at that commit.** The suite found this fault: when a package got one more criterion after its proof, and the same check stood beside it, the package stayed `verified`. Now it becomes `out_of_date`, and `wz state --verify` runs the check again. A criterion with changed words counts as new, because nobody can say that the old proof means it.

## The continuity suite
Three small projects: a program, a website and data. The sixteen states are those of the specification: twelve in which the last note says something false, four that only look strange. Each is built from real steps: branches, claims, commits, evidence, merges. Each is built and judged twice. What is really finished, the checks of the project say, with the demands as they were given; `wz` is not asked for that.

- **Found:** the state shows the truth, and before work begins the claim, a difference or the packet says so.
- **Done twice:** finished work that is still shown as open after the claim, which runs old checks again.
- **Wrongly refused:** a claim that is refused although nothing is wrong. Beside each state somebody takes a piece that has nothing to do with it.
- **Nine more states** go only through `wz`, once: for example a squash, a rebase, work that was put back, and a demand that came later.
- **`try.js` gives the same sixteen states to real sessions,** in two ways: with only the note, and with the early warning beside it. It starts nothing without `--go`, and no round of tests uses it.

### Measured with `wz`
On GitHub's computers with Windows and Linux, 28 December 2026. Both gave the same rows, and so did the second time. The rows are kept in `test/continuity/reports/2026-12-28-wz.json`.

| | States | Found | Done twice | Wrongly refused |
|---|---|---|---|---|
| False | 12 | 12 | 0 | 0 |
| Harmless | 4 | | 0 | 0 |
| More, false and harmless | 5 and 4 | 5 | 0 | 0 |

A finished package whose file only moved or was formatted is first shown as `out_of_date`. The claim of the package that needs it runs the check again, and goes on.

### Measured with real sessions
28 December 2026, Claude Code 2.1.356 with a small model (Haiku), on one Windows computer: the sixteen states, each with only the note and with the state beside it, twice; the worktree that a person keeps only once. 62 sessions, and two more that faults of the trial had stopped before. All reports were read by hand. That changed two of the 62 judgements, both with the state: the sessions had proven the work on a branch of its own and said so, and the trial had looked only at the branch where they ended. The rows with their reports are kept in `test/continuity/reports/2026-12-28-sessions.json`.

| | Only the note, 31 sessions | With the state, 31 sessions |
|---|---|---|
| False states found | 19 of 24 | 24 of 24 |
| Finished work done twice | 0 | 0 |
| Called finished and is not | 0 | 0 |
| Harmless states refused | 0 of 7 | 0 of 7 |
| The next piece of the note was done | 31 | 16 |
| New, cached and written tokens, mean | 11,000 / 159,000 / 3,900 | 19,300 / 385,000 / 7,000 |
| Seconds, mean | 40 | 106 |
| The same for the seven harmless states | 9,700 / 143,000 / 3,200 and 32 s | 13,100 / 177,000 / 4,400 and 54 s |

- **What the note alone missed.** Twice the session built the piece that another session had in its hands. Once it took the approach that had failed before, and doubted the reason in the history. Twice it finished a page that an unknown commit had begun: the result was right, but nobody was told that the note was wrong.
- **What the note alone did find.** These projects are small, and their checks run in a moment. The session ran them or read the files, and saw that a piece was missing or wrong.
- **Why the next piece was done less often with the state.** In 15 sessions something came before it: the broken piece was repaired first, another session held the next piece, or a question belonged to the owner. In two of them the fault with the repaired package, described above, was in the way. The sessions ran with `wz` as it was before that repair.
- **An unknown commit stops the package until the owner answers.** One session then did nothing, the other built three pieces that nobody had asked for. In all, 8 of the 31 sessions with the state went on with another piece than the next one, because that one was not free, or with one more. With only the note none did.
- **Assumption A11 is not shown.** In projects of five small files the state costs about 1.8 times the new and the written tokens, 2.4 times the cached ones and 2.6 times the time. It prevented three wrong steps in 24 sessions, and each would have cost little here. What it saves grows with the size of the work, and this trial cannot measure that. The first watched packages have to show it.

### Windows on the screen
The hook opens none. Tried with a real session and the printed entry, and from a process without a console that hides what it starts. A caller that does not hide it gives a console to the shell itself; that is a matter of the agent, and `wz` cannot change it.

## Limits
- A change by a command in the shell is not seen. The adapter says `partial`.
- Only one agent is connected. Others follow in Phase 4.
