# 12. New tests on the old code, and missing kinds of proof

25 December 2026, work package WP1.10 (R2-37, R2-43). The specification, sections 5.8 and 5.10, stays the source.

## Interfaces that later packages build on
| Part | Offers | Rule |
|---|---|---|
| `core/old-code.js` | `testsIn`, `untested`, `onOldCode`, `reports` | The only place that decides the value of `newTestsOnOldCode` in a final check |
| `core/copy.js` | `cleanCopy(root, commit, signal, { from, files })` | The same copy, with files of another commit on top. `restore` brings them back too |
| `core/proof.js` | `missing(profile, files)`, `missingFor(profile, files, paths)`, `report` | Expected kinds are data: `proof.expected` in `schema/defaults.json` |
| `core/reasons.js` | `notes(reports, code, ask)` | The same way of giving a reason as for weakened tests (R2-13) |

`--final`, `--ci` and `--status` give the fields `passOnOldCode`, `untested` and `missingProof`; the first two also `onOldCode`, with time and log for each check. The approval page (Phase 2) and the merge policy (Phase 7) read these. `wz profile --check` gives `missingProof` for all components.

## New tests on the old code
- **The old code gets a copy of its own,** as section 5.8 says. In the copy of the change, things that the new code built would still be there, and a test of them would pass for the wrong reason.
- **What installs and builds runs there first:** the checks with the purposes `installs` and `builds` that stand before the test in the profile. Without them every test fails on the old code because a tool is missing, and that looks like the good case. The purposes are data (`proof.prepares`).
- **If such a preparation fails,** `wz` tries it once more without the new tests. If it works then, the new tests do not fit the old code: `failed`. Otherwise `not_run`.
- **Only a program that ended by itself counts as `failed`.** A limit of time, a missing program or a folder that is not there is `not_run`: it says nothing about the tests.
- **A check that does not pass with the change is not tried.** The commit is not ready anyway.
- **"The old code already failed this check"** comes from the evidence of this device, under the same profile. Nobody runs the old tests for it, because that would be a third run.
- **A test that only went away is no new or changed test.** The value is then `null`, and changed code beside it counts as without a test.
- **A reason is asked for and never waited for.** Its key belongs to the check and to the content of the tests: it stays while other files change, and ends when a test changes. So a reason also stays if the code changes further with the same tests; the reviewer sees both.
- **The evidence of a check is written after its try on the old code.** A fault of this part gives `not_run` and never costs the evidence of the check.
- **`wz check` in the worktree and the repeated checks of `wz state --verify` do not try it.** Their records say `not_run` if tests changed, and nobody reports it.

## What it costs, and how often it reports a harmless change
Measured on 25 December 2026 with five earlier changes of this repository, on Windows, four cores, 27 to 45 percent busy. One run each, with only the named tests as the check, and without a check that installs or builds.

| Change | Tests | Result on the old code | Whole try | Of it the tests |
|---|---|---|---|---|
| `ffeb647`, new command | T2-01 | `failed` | 6.6 s | 0.2 s |
| `3000dee`, new rules | T2-08, T2-34 | `failed` | 9.4 s | 0.4 s |
| `9075b7e`, new part | running | `failed` | 8.1 s | 0.2 s |
| `1dd9563`, repair of two faults of timing | T2-01 | `passed` | 29.8 s | 22.0 s |
| `ee57399`, repair of a test helper | T2-01 | `passed` | 40.4 s | 28.6 s |

- **Time:** 6 to 12 seconds for the copy and the start, and then what the check takes on the old code: almost nothing if the new code is missing there, its whole time if it passes. A check of ten minutes can so add ten minutes, and a check that installs or builds adds its time too.
- **Reports:** two of the five changes are reported, and both were right as they were. A repair of a fault of timing and a change of tests alone usually pass on the old code. That is why a reason is asked for and nothing waits.
- **What this does not show:** all three `failed` came from a file that the old code did not have yet, the weakest form of the good case. Five changes are too few for a rate; the first use counts it.

## Missing kinds of proof
- **Only checks of the profile count,** also those with the stage `journey`. Those of `wz` itself never do.
- **A component without any file** has no proof of any kind, and is named.
- **An exception for a kind that a check gives anyway** is not shown.

## Limits
- A test also fails on the old code if the function it calls is not there yet, and one good test hides an empty one beside it.
- With several checks of behaviour each one is reported for itself. A check that never runs the new tests passes on the old code, and is reported although another one notices the change.
- An installing check with another purpose than `installs` or `builds` does not run on the old code. The tests then fail there, and `wz` takes that for the good case.
- Test data outside `tests.paths` does not come into the old copy.
- Whether a check of the profile really tests what its purpose says, nobody sees here. An empty check added only to silence the report is a change of the profile, which is protected.
