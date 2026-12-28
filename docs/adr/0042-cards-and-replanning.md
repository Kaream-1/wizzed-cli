# 42. Decision cards and a corrected plan

28 December 2026, work package WP3.06 (R10-06, E3-03, E3-04, E3-09, AR-02, AR-05, AR-07). The specification stays the source, sections 3.5, 4 and 6. It builds on [0025](0025-objective-branch.md), [0033](0033-failures-and-stops.md) and [0037](0037-scheduler.md).

## Interfaces that later packages build on
| Part | Offers | Rule |
|---|---|---|
| `core/cards.js` | `ask` writes a card or returns the one that is there, `all` gives every card with its answer | The only place that writes cards. The answer is a decision record, never a change of the card |
| `core/grants.js` | `grantsOf`, `allowed`, `filesFor`: what the owner allowed beyond a mandate | A grant for a package holds only for the package word for word |
| `core/plan-check.js` | `widened`, `wanted`: the mandate for one package, and what a plan would need beyond it | Every place that asks for the border of a mandate asks here |
| `core/replan.js` | `correct`, `askFor`, `count`, `madeOf` | The only place that changes a plan because of a stop |
| `core/same-failure.js` | `due`: three packages of one objective with one failure | Only reads |
| `core/scheduler.js` | The offers `pattern`, `ask` and `replan`, before all others | See [0037](0037-scheduler.md) |

## Decisions
- **The ID of a card is a checksum of what it is about:** project, objective, package, kind and the stop. So the same question is never asked twice, also when `wz` was ended by force between the question and its answer.
- **An answer is a decision record** of the type `mandate`, made at the terminal like every other. It is given once. A session cannot give it.
- **A yes widens the mandate once and for exactly what was shown.** The contract stays as it is. If the package gets another text, it is outside again.
- **A session proposes, code decides.** The session may only read. Its plan goes through the check of every plan, and through three more rules: what is finished or in work elsewhere stays word for word, an ID is never used for something else, and a proof that the contract names does not become a weaker one. It gets two tries.
- **Four stops correct the plan:** the package cannot work as it is, it is too large, a request without a usable path, and a new dependency where the mandate says `refuse`. Used up limits stay a stop without a card, because no yes would solve them.
- **A request stands in a commit message:** `Request (<path>): what has to change there, and why`. Commits are what a session leaves behind in any case, and they outlive it. With a path code makes one package of it without a session, and that does not count as planned again. Its ID is a checksum, so one request leads to one package. It is finished by a check, never by the word of a session: a fast check that looks at its paths, or else one that proves the other packages of its milestone. If there is none, a session plans.
- **A milestone that was offered keeps its packages** ([0040](0040-milestone.md)). A new one would never be looked at, because the owner decides about exactly the commit that they saw. Only a return opens it again.
- **What counts for `maxReplans` is the session,** whatever came of it. Otherwise plans that are refused could go on without an end.
- **The note in the journal comes before the plan moves.** One whose plan never arrived does not count as a correction.
- **Three packages with the same failure** stop the start of others until one session has looked at all three. Their fingerprint is the one of [0033](0033-failures-and-stops.md).
- **A package waits for a need that a new plan gave it,** also if its own work began before. When the need is there, the package is joined with it before its next session.
- **After three equal answers** to the same kind of question `wz` says that the mandate itself may have to change. It changes nothing.

## Limits
- **A repair at the end of a milestone, or a conflict with the target branch, that needs a step outside the mandate** ends the loop with its reason and writes no card.
- **The end date of a mandate has no card.** Only a new yes to the contract helps.
- **What "rarely helps" means in numbers** (AR-07) is not decided. `wz objective --status` shows how often it was planned again, how many plans came of it, and how many of these lie in an accepted milestone.
- **Whether a corrected plan is a good one,** code cannot know. It knows only that the plan keeps the rules.
- **Cards lie on one device.** Another device asks again, with the same ID if the stop is the same.
