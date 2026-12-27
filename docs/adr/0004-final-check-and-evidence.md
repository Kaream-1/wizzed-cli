# 4. The final check and the evidence

25 December 2026, work package WP1.05. The specification stays the source.

## Interfaces that later packages build on
| Part | Offers | Rule |
|---|---|---|
| `core/copy.js` | `cleanCopy(root, commit, signal)` → `{ root, env, restore, remove }` | `remove` belongs in a `finally`. WP1.10 uses it for the old code |
| `core/evidence.js` | `write(claim, result, …)`, `read(project, commit)`, `verdict(required, records, sameProfile)` | The only writer of records. `verdict` is the only place that says `ready` |
| `core/packages.js` | `read(root, commit, id)`, `provingChecks(package, profile)` | |
| `core/files.js` | `createFile`, `withLock(project, work)` | Hold the lock for moments only, never while a check runs |
| `core/running.js` | `areRunning([{ pid, at }])`, `isRunning(pid, at)` | Always give the time of the record: the number alone may mean another program by now. Ask for all at once |
| `core/claim.js` | also `claimsOn(project, branch)`, `caller(env)` | |
| `core/check.js` | `changes(root, target, commit)`: with a commit, only what is committed. `runChecks` also takes `env` and `after(result)` | |

## The clean copy
- **A clone that borrows the objects of the project, not `git worktree`.** A worktree would write into the project and share its branches and hooks; a check that uses Git could then change them. The copy cannot push back either.
- **A check sees nothing of the project's folder:** folders of the project are taken out of the search path, and the variables that Git sets for its hooks are removed. A check that names the folder with its full path still reaches it; this is not an isolation.
- **Installed parts are not in the copy.** A project puts a check that installs them first in its list, with `"when": ["**"]` and the stage `full`. The needs of the later checks are tried only when it is their turn, in the copy. This works without a new field.
- **What a check changes in files of the commit is put back** and reported (`CHECK_CHANGED_FILES`), so the next check sees the commit again. New files stay.
- The copy is removed at the end. If `wz` was ended by force, the next final check removes it.
- Not tried: submodules and files that Git keeps outside the repository. They would be missing, so checks that need them fail.

## The evidence
- **New optional field `ranIn`** (`clean_copy` or `worktree`), because `wz check` also writes records, and the files of a worktree can differ from the commit. Only `clean_copy` counts for `ready`.
- **The order of records does not matter.** One failure at a commit stays: failed and passed is `unstable` and counts as failed (section 8). A new commit starts again. A check that did not run may run later.
- **Evidence made with another profile does not count.** Otherwise a stricter check could be "passed" by a run of the old one. Other changes of the target branch do not matter.
- **A record is one line without a line break at its end,** so that no setting for line ends changes it. The name of the file holds the start of the commit and a checksum. A changed record is an error (`DAMAGED_RECORD`). This finds accidents, not somebody who also changes the name.
- **`newTestsOnOldCode`** was `not_run` for `behaves` if test files changed. Since WP1.10 the final check tries it ([0012](0012-old-code-and-proof.md)).
- The model comes from the variable `WZ_MODEL`, like the session and the agent.

## Decisions where the specification is silent
- **Without a claim of this session on this branch** `wz check --final` stops at once with exit 4: nothing could be recorded, and so nothing could become `ready`. `wz check` runs and says that nothing was recorded.
- **Two packages held on one branch by one session:** refused, because a record belongs to one package.
- **A claim lost while the checks run** ends the run with exit 3.
- **A check that proves a criterion of the package is required,** also if no changed path matches it.
- **No committed change:** exit 4, never `ready`. **No check at all matches:** `ready` with the warning `NO_CHECK`, because gaps in the profile are reported and block nothing (R2-43).
- **`blocked_by_earlier_failure` stays unused.** If the installing check fails, the later ones say which need is missing. Knowing the cause for certain would need a new field for the order of checks.
