# 20. The product plan as code

26 December 2026, work package WP3.11 (R3-42, R3-44, R3-45, R3-46, R3-51, R3-52). The specification, sections 3.2 and 3.12, stays the source. How it is used: [Plan a whole product](../use.md#plan-a-whole-product).

## Interfaces that later packages build on
| Part | Offers | Rule |
|---|---|---|
| `core/product-plan.js` | `read(view, profile)`, `readAt`, `writeIndex`, `placesOf` | Reads a plan. Tables are known by their headings, IDs by their form |
| `core/product-plan-check.js` | `check(plan, { approved, second })`, `differs`, `waitingFor`, `disproved`, `others` | The only place that says whether a plan holds |
| `core/product-plan-approval.js` | `answers`, `accepted`, `open` | The only place that says whether the owner's yes counts. The page of WP3.12 writes the record |
| `core/product-plan-status.js` | `status(at)`, `linked(id, contract, plan, product plan)` | What is proven, in work and open; `start` is what a scheduler may offer |
| `core/product-plan-order.js`, `core/build-order.js` | `arrange(plan, { ids })`; the rules of the order | `Tools/make-schedule.js` uses the same rules |
| `core/state.js` | `rebuild(at, { planned })` | Packages of an objective have no file of their own; their criteria come from its plan |

## Decisions where the specification is silent
### The yes
- **A decision record of type `plan` by `owner` names the commit; the texts are compared,** not the place of the commit in the history. Requirements, their scope items and tests, and the limits of each phase must be equal. How it is built may change.
- **The newest yes decides.** A later no to the same text takes it back. If the accepted commit is gone, nobody can compare, and `--check` is an error until there is a new yes.
- **A proposal covers a change only if what, why and effect are filled in,** and only if it did not stand in the accepted plan already.
- **An ID counts as used again** if it was away and comes back with another text, or if fewer than a fifth of its words stayed. A package that still builds the same requirements is the same package. "Not used again" in the plan retires an ID.

### What is proven
- **An item with a check is proven** if the contract counts, its milestones are planned in full, a criterion with the same ID names the same check, and every package with such a criterion is verified and in the target branch.
- **An item with `owner`** needs the accepted milestone, and that commit in the target branch. **An item with `session` is never proven** until its result is stored (WP3.07).
- **A requirement is proven** if every item that names it is. **A phase is at its end** when all its objectives are finished.

### Order
- **`wz plan --order` is an addition.** Section 7.3 says that code sorts the packages, but no command did it. It gives IDs only as long as there is no yes and the target branch has no packages, so an adopted plan keeps them.
- **In the plan of an objective** a whole milestone is recognised in `waitsFor`, by its ID or by the word. A reason stands in brackets.

### Adoption
- **It invents no requirement and no test.** It adds the place in the profile, the index, sorted packages, an open line for each missing part, and one table of the requirements that stand only in headings or lists.
- **The commit is made without the worktree and without the index of Git,** on the new branch `wz/plan-adopt`.
- **`productPlan.old` is an addition.** Without it Wizzed's own `Archive/` would count as a second plan.

### Protection
- **The plan folder is class `protected`,** also at its usual place when the profile names none.

## Measured
Windows, 26 December 2026, with other builders at work on the same computer: Wizzed's own plan (455 requirements, 162 packages, 11 phases) is read in 60 to 80 ms and checked in 200 to 400 ms. The whole command takes about 4 s then, nearly all of it for starting Git.

## Limits
- **Code sees the form and not the sense.** Whether the plan is right is for the independent review (R3-43) and for the owner.
- **The yes is a file on this device.** It is entered with `wz plan --decide` ([0046](0046-product-plan-as-work.md)).
- **A source of a number is recognised by a word or a link in its line.** Whether it is true is not seen.
- **Wizzed's own requirements show as "without an objective",** because its packages were not built under contracts.
- **An older `wz` refuses a profile with `productPlan`,** because it does not know the field.
