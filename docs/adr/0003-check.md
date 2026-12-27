# 3. `wz check`

25 December 2026, work package WP1.04. The specification stays the source.

## Interfaces that later packages build on
`core/check.js`:
| Offers | Rule |
|---|---|
| `changes(root, target)` → `{ base, paths }` | Commits, uncommitted and new files since the branch left the target. A renamed file counts with both names. Ignored files do not count |
| `select(profile, paths)` → checks | The only place that applies `when` |
| `runChecks(profile, checks, { root, logs, signal })` → `{ results, warnings }` | `root` can be a clean copy (WP1.05). One after the other |
| `outcome(results)` → `{ errors, exitCode }` | 1 if one failed, otherwise 4 if one did not run |

A result has `check`, `purpose`, `stage`, `result`, `reason`, `exitCode` and `durationMs` as in the evidence record (section 5.5), and also `message` and `log`. The records are described in [0004](0004-final-check-and-evidence.md).

## Decisions where the specification is silent
- **A program that is not found** is `not_run` with `missing_need: <program>`, also without a declared need. Anything else that stops a check from starting, such as a folder that does not exist, is `failed`.
- **Several needs are absent:** the first one in the order of the check gives the reason.
- **Ctrl+C:** the running check and all that follow are `not_run` with `stopped_by_person`, exit 4.
- **The answer never repeats what a check printed.** With `--json` it names the log. For people the last 20 lines of a failed check are shown.
- **A check does not see `WZ_AGENT`, `WZ_SESSION` and `WZ_MODEL`,** so it cannot treat an agent differently (E1-03).
