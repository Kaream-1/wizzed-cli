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

## Limits
- A change by a command in the shell is not seen. The adapter says `partial`.
- Only one agent is connected. Others follow in Phase 4.
