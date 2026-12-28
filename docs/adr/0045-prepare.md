# 45. A new work folder is ready by itself

28 December 2026, work package WP2.18 (R4-64). The specification stays the source, section 3.13. It builds on [0011](0011-what-comes-in.md), [0018](0018-watched-run.md) and [0021](0021-checkpoints.md).

## Interfaces that later packages build on
| Part | Offers | Rule |
|---|---|---|
| `core/ready.js` | `makeReady(at, claim, place)`, `outputOf(error)` | The only place that runs `prepare`. `wz run` calls it before the first session of a run, `wz claim` where it makes a worktree |
| Journal | The action `prepare`, with the branch as its key | A worktree is ready if the last one that ended well is newer than the worktree |

## Decisions
- **Before a session, not before a check.** If only the final check or the review is missing, nothing is installed in the worktree: the final check has a clean copy of its own.
- **Once for each worktree.** A command that failed or was cut off runs again with the next start, in the same folder. A command that changes on the target branch later does not run in a worktree that is ready already.
- **A failure is no attempt of the package.** No session has worked, so nothing is counted and no repair session starts. In the loop of an objective it ends the loop, because the next package would fail in the same way.
- **The same walls as around a session:** only the known variables of the environment, no push right, everything that was started is stopped at the end. The settings of Git are compared before and after, because a library can write there while it is installed. The person sees a change once and decides with the next start.
- **A branch that already brings other parts than its target is compared with `.wizzed/intake.json` first.** Otherwise a worktree that is made again would install what nobody has allowed yet.
- **Changed files of the commit are put back,** if nobody had work in the folder. Otherwise the session would begin with changes that are not its own.
- **`wz claim` keeps the claim and gives a warning.** It starts no session, and whoever claimed the package can look at the folder.
- **The output stands on the screen and in the log, never in the journal,** as with a check.

## Limits
- **The commands run with the rights of the person,** like every check of the project.
- **Tried with commands made for the tests,** not yet with a large project.
