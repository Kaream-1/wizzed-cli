# 37. The scheduler and the loop of an objective

28 December 2026, work package WP3.05 (R1-10, R10-05, E3-10). The specification stays the source, sections 3.4, 4, 6 and 9. It builds on [0016](0016-objective-formats.md), [0018](0018-watched-run.md) and [0025](0025-objective-branch.md).

## Interfaces that later packages build on
| Part | Offers | Rule |
|---|---|---|
| `core/scheduler.js` | `see(at)` → `{ packages, offered, objectives, known, state, stands }`: a state, the reason and what is missing for each package, the offers in order, the progress of each objective | Only reads. Nothing that it says is stored |
| `core/workflow.js`, `workflows/*.json` | `load(id)`, `position(workflow, given)`: the first step that has not passed | Five kinds of steps and a closed list of conditions. Anything else is refused |
| `core/planned.js` | `placed(at, name)` adds `objective`, `planned` and `against` for a package that stands only in a plan | Check, claim, review and run get their basis from here |
| `core/objective-run.js` | `runObjective(root, id, one)` | The only loop. It begins each round with what Git, records and journal say |
| `core/branch.js` | `push` takes `where`: whose journal keeps the push | For branches that no claim holds |

## Decisions
- **An offer has a kind:** `go-on`, `repair`, `integrate`, `new`, in this order (since WP3.06 `pattern`, `ask` and `replan` come before them, see [0041](0041-cards-and-replanning.md)), because finishing comes before starting. Among equals priority counts, then the longest chain that waits.
- **Finished means** integrated into the branch of the same objective, or accepted by the owner and in the target branch. For a package of another objective the owner accepts the milestone. Before the first such package begins, the target branch is merged into the objective, as the work lies there.
- **What only the owner can solve is not offered again by itself:** a fault of the plan, a new dependency, a package that is too large, used up limits. A return by the owner or a changed package opens it.
- **A package that somebody without a run still holds is not offered,** also if nobody seems to work there. `wz run` takes over only what another run left.
- **One question for the whole objective.** The person agrees to a contract with limits, so a question for each package would add nothing. They stay at the terminal.
- **A list names the stops that concern one package only.** Every other error ends the loop, also one that nobody thought of. The other way round, an unknown fault would be repeated with every package.
- **The same step at the same commit is not done twice** (`NO_PROGRESS`). This is the last wall against a loop without an end.
- **A package that was taken out begins with a diagnosis,** as the workflow `repair` says. If it is taken out again after that, it stops for a person.
- **The share of the mandate is added up from the journal:** what the sessions of the packages used of the weekly window in the last seven days. A session without a measured value counts with its reserve. Seven days need no knowledge of the reset, and are never more generous than the window.
- **A remote repository that does not answer stops nothing.** The next push brings everything. A branch that somebody else changed there, or a secret, ends the loop.
- **If the target branch fails by itself,** it stays outside, a warning says so, and the work goes on from the older state.

## Limits
- **The steps of `feature` after `work` are not carried out:** all checks together, journeys, acceptance and the page of a milestone come with WP3.07. The loop says so at the start and at the end.
- **Cards and a new plan** came with WP3.06: [0041](0041-cards-and-replanning.md).
- **The share is looked at between packages.** One package can go above it. Money (`usd`) is not kept, because no agent reports it; the person is told before the question.
- **A commit on the target branch that nobody explained still stops the claim** of a package whose files it touches, also of the one that solves the conflict with it. That is the rule of every package ([0007](0007-state-and-recovery.md)). The loop ends with the question, and goes on after the owner's answer.
- **One package at a time.** Side by side comes with Phase 7.
- **`wz next` compares everything with Git,** so it takes as long as `wz state`.
