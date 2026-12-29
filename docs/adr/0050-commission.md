# 50. One signature above the contracts

29 December 2026, work package WP3.16 (R3-63, R3-64). The specification stays the source, section 3.13. It builds on [0016](0016-objective-formats.md), [0025](0025-objective-branch.md) and [0040](0040-milestone.md).

## Interfaces that later packages build on
| Part | Offers | Rule |
|---|---|---|
| `core/commission.js` | `parse`, `gaps`, `open`, `raised`, `exceeds`, `complete`, `judge`, `sumOf` | Only rules. It reads no file and asks no Git |
| `core/steps.js` | `all`, `write`, `controllerOnly` | The only place that writes a step. Never a session |
| `core/commission-work.js` | the command, `acceptMilestone`, `acceptPlan`, `usedBy` | The loop calls `acceptMilestone` once for each commit that waits, and the draft of a plan calls `acceptPlan` at its end |
| `core/approval.js` | `commission` and `allowedBy` in the answer of `approvals()` | Everybody asks here whether a contract counts |
| `core/accepted.js` | `answers` also holds steps about milestones, with `allowedBy` | A later word of the owner counts more |

## Decisions
- **The format requires only version and ID.** A strict format would stop at its first gap. So the kit asks for all of them in one list.
- **The owner's yes is a decision of the type `mandate` with `details.commission`.** The text on the target branch is compared with the signed one, field by field. Lower limits count at once; anything higher or different needs a new yes. This way "from the next step on" needs no second signature.
- **A contract counts under a commission only with a step of `wz` for exactly this text.** The step holds a checksum of the contract, so it is found again after a squash merge. A contract that somebody wrote by hand needs the owner.
- **What a draft leaves out is filled in, what exceeds is refused.** Nothing is cut in silence.
- **The sum follows the order of the steps.** The contract that goes over the limit is the later one, whatever its name is. A finished objective takes no weekly share any more, but its money stays counted.
- **The share is looked at twice:** as promised to contracts, and as used by all objectives together in seven days. A card can widen a mandate, never the commission.
- **A milestone is accepted only where the page would advise the owner to accept.** So no second opinion about warnings exists. Items that only a person can judge are recorded as not judged yet.
- **The same holds for the product plan.** `acceptPlan` asks the page of the plan. `showPlanFirst` asks for the owner's own yes, so a step does not count there. Decisions that only the owner can make stay open and are named in the step.
- **No two steps have the same time.** Their order decides which contract gives way, and two in one millisecond would leave that to chance.
- **A step is no decision.** It lies in its own folder and names the commission and its signed commit.
- **`notNeeded` in an account, `alone.paths` and `mandate.places` are additions to the format.** Without the first, a program without an address could never start.
- **What looks like a key is refused in the whole file,** also a long random text of no known form. The message names the field and never repeats the text. An ordinary name that looks like a key has to be written differently.

## Limits
- A product plan is accepted at the end of `wz plan --draft` only.
- `merge`, `firstRelease` and `unattended` grant nothing yet. A person merges, releases and starts each run.
- Money is compared between contracts. No agent tells what a session cost, so what is spent is not measured.
- The steps lie on the device where they were made. On another device a contract from a commission does not count.
