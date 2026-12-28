# 44. Assumptions, stand-ins and the six reasons for a question

28 December 2026, work package WP3.17 (R3-65 to R3-67). The specification stays the source, sections 3.1, 3.5 and 3.14. It builds on [0040](0040-milestone.md) and [0042](0042-cards-and-replanning.md).

## Interfaces that later packages build on
| Part | Offers | Rule |
|---|---|---|
| `core/assumptions.js` | `read` and `faults` for a commit message, `look` for the commits of a package, `marks` and `standIns` for a commit, `ordered` and `questions` for the owner | Judges, writes nothing |
| `core/missing.js` | `settle`: register, cards and packages, at the start of each round | The only place that turns an assumption into work |
| `core/objective-branch.js` | `saveAssumptions` | The only place that stores the register |
| `core/cards.js` | `unfit`: whether a reason fits its fact | Every card goes through it, also those of `wz` itself |

## Decisions
- **A session records in the message of a commit,** like a request. So it is known when it was said, and it outlives the session. A mark in a file that is older than the record is a fault: what is noted after the work is an excuse.
- **A fault goes back to a session, not to the owner.** `ASSUMPTION_FAULT` is a failure like that of a check, with the same limits.
- **The register lies on the branch of the objective** and does not raise the class, because it grants nothing.
- **An answer becomes a package.** Its goal begins with the name of the assumption, and by that `wz` knows that the answer was taken up. A package that has not begun gets the answer in its packet instead.
- **A stand-in is found by its mark, not by the register.** The last look and the owner's yes both search the commit. So one that nobody recorded is refused as well.
- **While a stand-in waits for its answer, no milestone is looked at.** A look would cost a session and could only find that. All other packages go on.
- **A card needs a reason and a fact that fits.** Money needs an amount with a currency, a requirement its ID in the contract, something outside the mandate a path that really lies outside. What does not fit is decided by the next session. After the third such question the plan is corrected, and `maxReplans` limits that.
- **An old contract behaves as before.** Only an assumption with `canUndo` stands in the register and no longer holds the whole contract back.
- **The skill `spec` stays as it is.** Its drafts stay valid, and another text would need new comparisons.

## Limits
- **Whether a fact is true,** code cannot know. It knows only that the fact has the right form.
- **A single package without an objective** has no register. Its questions stop the run as before.
- **After a milestone was offered** an answer about it waits until the owner returns it.
