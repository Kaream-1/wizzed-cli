# Drive: from the owner's words to an accepted result

One package is one piece of work that fits one session. Take them one after the other. Who is meant in the column "Who": `owner`, `you`, `wz`, or a `session` that `wz` starts.

## From the wish to a package
| Step | Who | Command | Leaves behind | Finished when | Then |
|---|---|---|---|---|---|
| 1 Understand the wish | you | `wz state` | Nothing | You can say in one sentence what will be different, and how one sees it. Ask only what changes the result | 2 |
| 2 Look at what is there | you | `wz check --impact <file>` | Nothing | You know which files the wish touches. Without an engine for this, search yourself | 3 |
| 3 Write the package | you | `git switch -c <branch>` | A draft of `.wizzed/packages/<id>.json`, from the example in `wz --guide create` | Each criterion names its proof, and `touches` names only the files it needs. The file is written **before** you ask for the yes | 4 |
| 4 Agree on it | owner | `git merge <branch>` | The package on the target branch with `approved: true` | The owner said yes to goal, criteria and exclusions. After that yes you may do the merge | 5 |
| 5 Look whether it is read | you | `wz state <package>` | Nothing | It shows the package as open and names no fault | Build |

Does the wish need more than one session? Cut it so that each package gives something to look at, and agree on the list first. For a new product or many packages see "Product plan" in `wz --guide create`.

A wish that needs no change of a file needs no package. Every other one does, also a repair of one line. You may look for its cause before; the change itself waits for the yes in step 4.

**One yes for a whole product.** Only if the owner wants that: the file is described in `wz --guide create`, "Commission". The owner reads `wz commission --page` and answers at the terminal with `wz commission --decide accept`; to take it back: `wz commission --decide return --reason "<reason>: <own words>"`, and the same with `reject`. You never answer for them. It can be ended at any time, and `wz commission --status` shows what was made from it.

## Build
Choose one way. The first is the usual one: another session builds, and `wz` proves.

**With `wz run`**

| Step | Who | Command | Leaves behind | Finished when | Then |
|---|---|---|---|---|---|
| 1 Look first | you | `wz run <package> --dry` | Nothing | It shows branch, model and next step, and names no obstacle | 2 |
| 2 Start it | owner | `wz run <package> --watch` | A branch, a worktree of its own, commits, evidence, a review, a handoff | The command has ended and says how. It repairs and has the work reviewed by itself, within limits. It asks before it starts, and it works only at a terminal with a person | 3 |
| 3 Read the end | you | `wz state <package>` | Nothing | The package is finished, or you know what failed | Finished: it is reviewed too, so "Review and decision", step 5. Not finished: step 2 again; it goes on from the last commit. `LIMITS_USED_UP`: `wz --guide trouble` |

To say something to the session of a run: only the owner can, in another terminal, with `wz run --tell <package> "<text>"`. It widens nothing. To end a run early: `wz run --stop` in another terminal, or `Ctrl+C` where it runs. The work is saved. After a severe error only the owner lets runs start again: `wz run --restart`.

**You build it yourself**, if the owner wants that

| Step | Who | Command | Leaves behind | Finished when | Then |
|---|---|---|---|---|---|
| 1 Go to a branch | you | `git switch -c wz/<package>` | The branch | You are on it and nothing is uncommitted | 2 |
| 2 Hold the package | you | `wz claim <package>` | A claim in your name | It answers "Claimed" | 3 |
| 3 Build | you | `wz check` | Commits on the branch | The fast checks pass, tests and documents belong to the change, and everything is committed | 4 |
| 4 Prove it | wz | `wz check --final` | Evidence for exactly this commit | It ends with 0. `wz check --status` says the same later | Review |

Change files of the product only while you hold a claim, and only those that `touches` names. A new commit needs a new final check.

## Review and decision
In the worktree that holds the commit. After `wz run` that is the folder behind "Worktree:" at its end; `git worktree list` shows it too.

| Step | Who | Command | Leaves behind | Finished when | Then |
|---|---|---|---|---|---|
| 1 Hold the package | you | `wz claim <package>` | A claim. Skip this step if you still hold it | It answers "Claimed" | 2 |
| 2 Have it reviewed | session | `wz review` | The record of the review, and of the security pass if the change needs one | It ends with 0, or names findings | Findings: 3. None: 4 |
| 3 Repair | you | `wz check --final` | A new commit with new evidence | It ends with 0 | 2 |
| 4 Give it back | you | `wz claim <package> --release` | No claim | It answers "Released" | 5 |
| 5 Show the page | you | `wz review --page` | Nothing | The owner has seen it, with your explanation in plain words | 6 |
| 6 Decide | owner | `wz review --decide accept` | The decision about exactly this commit | It is recorded. The other answers are `wz review --decide return --reason "incomplete: <own words>"` and the same with `reject`; the list of reasons stands below | Accepted: 7. Returned: build again, the reason is passed on. Rejected: stop |
| 7 Merge | owner | `git merge wz/<package>` | The change on the target branch | It is there. A pull request does as well. After a clear yes you may do it | 8 |
| 8 Look whether it arrived | you | `wz state` | Nothing | The package shows as merged | The next package |

- If `wz` cannot start an agent for the review: `wz review --packet` prints what a reviewer needs. That helps a person. It is no recorded review.
- `return` and `reject` need one of these reasons first: `wrong-behaviour`, `incomplete`, `not-wanted`, `poor-quality`, `too-large`, `unclear-page`, `other`. Own words can follow a colon, and they help the next session. Ask the owner which one it is: do not choose it for them.
- For a protected change the owner types `wz review --decide accept --reviewer "<name>"`, with the qualified person who looked at it.
- `wz` decides whether a change needs a security pass, and `wz review` makes it. As long as it is missing, the page says "Do not decide yet" and nobody can accept: run `wz review` again.
- A finding that you think is wrong is not yours to drop. Show it to the owner with your reason.

## Between two packages
Tell the owner in a few lines what is proven, what is not, and what comes next. Take it from `wz state`, not from memory. `wz review --outcomes` shows what became of each decided package: attempts, repairs, findings, and later changes to it. If the conversation gets long, that is no loss: a new session finds everything with `wz --guide start`.

**If the decision names something to learn:** ask the owner whether to go on, because it may start a session, then run `wz review --lessons`. Each lesson needs a form, and a check is the strongest. Bring it as a package of its own, and after its commit run `wz review --lesson <id> --proof check:<name>` in that branch; for another form `rule:`, `document:`, `skill:` or `pack:` with the file. If it is refused, repair the check, never the lesson. It counts once the owner accepted the package and it is merged.
