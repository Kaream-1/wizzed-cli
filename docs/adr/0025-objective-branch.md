# 25. The branch of an objective: integration, removal, freshness

27 December 2026, work package WP3.02 (E3-05, E3-06). The specification, sections 5, 6 and 10, stays the source.

## Interfaces that later packages build on
| Part | Offers | Rule |
|---|---|---|
| `core/objective-branch.js` | `start`, `integrate`, `takeOut`, `freshness`, `refresh`, `savePlan`, `beginning`, `look` | The only place that moves `wz/obj/<id>`. There is no command for it: the loop of the controller (WP3.05) calls it |
| `look` | What is in, what was taken out and why, unknown commits, what is not tried yet | Only reads. `wz objective --status` shows it |
| `beginning` | The commit where the branch of a package begins, the files with marks of a conflict, and the reason | The only right start for a repair. An integration refuses a commit that does not begin there |
| `core/journal.js` | `append` and `around` take `objective` | The entries `objective`, `objective-begin` and `objective-conflict` belong to this file |
| `core/check.js` | `against` and `planned` for the final check and the status | A package of an objective is compared with the branch of the objective, and its criteria come from the plan |

## Decisions where the specification is silent
### Moving the branch
- **Without a worktree.** `wz` makes the commit from objects, writes it into the journal, and moves the branch only if it still stands where it stood. So no open folder is touched, and a `wz` that is ended by force leaves no commit that nobody can explain.
- **A commit that the journal does not name came from somebody else.** Then nothing moves any more. The message lists the commits, and the hint names the last state of `wz`. This also holds for a branch that was set back, deleted, or made by hand before the start.
- **A branch that is open in a folder is not moved.** Its files would no longer fit to it.
- **Every merge takes the guard of `core/git-settings.js`** ([0021](0021-checkpoints.md)), so a program that a session wrote into the settings of Git does not start here. `test/objective-programs.test.js` proves it with planted ones.
- **An integration that was not tried is finished first.** If `wz` ends between the merge and its checks, or if a check could not run, the next step runs them before anything else. A check that could not run says nothing about the package, so it takes nothing out.

### What may come in
- **Asked at the moment of the merge, and not believed from before:** the yes to the contract, the needs of the package, its final check, its review, its files and the mandate. The class comes from the files that changed, not from the plan.
- **The security pass is asked for too** (28 December 2026), through `whole` of `core/review.js` ([0026](0026-security-pass.md)). A change with a reason for a pass is refused without one (`SECURITY_MISSING`) and with one that failed (`SECURITY_FAILED`). For a package that solves a conflict, only its own changes give a reason, not those that came from the target branch.
- **The plan is no part of a package.** A package that changes `plan.json` changes a file that does not belong to it. The limit that [0016](0016-objective-formats.md) names is met this way: the file stays protected, and only the controller stores a new revision, after the check of the plan.

### Taking out
- **By new commits, one for each package, the newest first.** Nothing is rewritten.
- **With a package go** those that need it, those that changed the same lines later, and, as long as the fast checks fail, the newest of the later ones. Nothing moves before a state is found that passes. If there is none, `wz` says so and takes nothing out.
- **The repair begins with the old work brought back.** Git takes the commits of a removed package for known: a simple second merge would bring only what is new, and the rest would be missing without a word. So `beginning` makes a commit that takes the removal back, and `integrate` refuses a commit without it.

### Freshness
- **The checks run before the branch moves,** other than with a package. Taking such a merge back would later take the work of others out of the target branch, when the milestone is merged.
- **A conflict becomes a package** `<id>-fresh-<n>` at the front of the present milestone, and so does a state that fails only together. The package begins at the merge of both sides, with the marks of the conflict. The plan with it goes through the same check as every plan. If the check refuses it, for example because the files lie outside the mandate, nothing is stored and the faults are returned for a decision card.
- **If the target branch fails alone,** no package is made: nothing in this objective could repair that.
- **Due** is a branch that is behind and was not joined for a day. Who waits for a milestone asks `refresh` in any case.

## Measured
In a small project with two fast checks that do nothing, in a Linux container with two processors, 27 December 2026. The time of the project's own checks comes on top.

| Step | Time | Programs started |
|---|---|---|
| Look at the branch | 0.1 s | 6 |
| Merge a package, with its checks | 1.3 s | 33 |
| Merge a package that fails, and take it out again | 1.4 s | 37 |
| Take out one package later | 0.5 s | 18 |
| Merge the target branch in | 0.4 s | 21 |

Windows starts programs much more slowly, so the same steps take longer there. That was not measured, because other work ran on the computer.

The tests ran with Git 2.39 too, so nothing here needs a newer one.

## Limits
- **The journal is a file of this device.** On another device the branch counts as started elsewhere. Taking an objective over comes in Phase 4.
- **Not built here:** the loop and the push of the branch (WP3.05), the milestone branch (WP3.07), decision cards and a new plan after a removal (WP3.06).
- **`wz run` and `wz review` do not know packages of an objective yet.** Both compare with the target branch and read the package from its own file. WP3.05 has to give them `against` and `planned`; the places are `core/packet.js`, `core/run.js` and `prepare` in `core/review.js`.
- **Only the fast checks run after an integration,** as the specification says. What needs all checks shows at the milestone.
