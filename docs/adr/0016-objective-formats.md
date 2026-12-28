# 16. The formats of the objective layer, the plan check and the approval rule

26 December 2026, work package WP3.01 (R1-09, R10-04, R10-07, E3-01, E3-02). The specification, sections 3.1 to 3.3 and 3.6, stays the source; the decision record is in Spec 02, section 3.3. How it is used: [Agree on a larger piece of work](../use.md#agree-on-a-larger-piece-of-work).

## Interfaces that later packages build on
| Part | Offers | Rule |
|---|---|---|
| `schema/` `contract`, `plan`, `goals`, `interface`, `decision` | Five new formats, version 1 | Only new optional fields from now on. The list of decision types is complete from the start |
| `core/objectives.js` | `parseContract`, `parsePlan`, `parseGoals`, `parseInterface`, `misfits`, `atCommit`, `inWorktree`, and the names of the files | Reads and checks one file. It never says whether something is approved |
| `core/plan-check.js` | `check(plan, contract, { profile, elsewhere, interfaces })` → `[{ path, message }]` · `outside(mandate, package, profile)` → reasons · `cycle(needs)` | The only place that says whether a plan holds, and where a mandate ends |
| `core/approval.js` | `approvals(at)` → objectives and packages, each with `approved` and `why` · `withoutGoal` · `decisions(project)` | The only place that says whether a yes counts. It writes nothing |
| `core/patterns.js` | `covers(outer, pattern)` | Whether everything that a path pattern can name is also named by others |
| `core/class.js` | `classify` has a fourth parameter `fits` | For a plan, whose paths are patterns too. Without it nothing changes |
| `wz objective --check`, `--status` | The two commands that only read | The others of section 9 come with their packages |

## Decisions where the specification is silent
### When a contract counts
- **Two things together:** `approved` is true on the target branch, and a decision record of type `contract` by `owner` accepts a commit with the same text. One alone is not enough: a merge is not a yes to a mandate, and a record does not put a file onto the target branch.
- **The text is compared, not the place of the commit in the history,** so a squash does not cost the yes. `approved` itself is left out of the comparison, because the owner sees a draft. If the commit is gone, nobody can compare, and a new yes is needed.
- **The newest yes decides.** A later `return` or `reject` for the same text takes it back, also one for a commit that is gone. A no to another text does not.
- **After the last day of `until` it no longer counts,** by universal time, like the exceptions in `intake.json`.
- **A damaged decision record stops the command.** It could be a no.

### Packages
- **Each package of a plan is judged alone.** One outside the mandate does not take the others with it. A plan with faults is named by `--check`; `--status` does not run the plan check. So WP3.05 must offer nothing from a plan that the check refuses.
- **The class in a plan is an estimate, and a low one opens nothing.** If every file that a path can name has a higher class by the rules of the project, that class counts. A wide path that only contains a protected file is left to the gate, which sees the real files.
- **One ID used twice:** neither package is approved, because nobody can say which one was meant.
- **The plan is read** from `wz/obj/<id>` here, then from the same branch of the remote repository, then from the target branch.
- **A package works on an acceptance item** if one of its criteria has the same ID. This stands in Spec 03, section 3.2, now; the example there was corrected, because its full milestone covered an item that no package worked on.

### Path patterns
- **"Inside the mandate" is worked out exactly,** by walking through both patterns at once. Comparing letters would refuse `src/a/*` inside `src/**`, or let `src/**/x` out of `src/a/**`.
- **After 20,000 steps the answer is "not inside".** So a pattern made to be hard costs a refusal and never a hole.

### Values that the specification does not list
- `newDependencies`: `ask`, `allow`, `refuse`. `status` of an assumption: `open`, `confirmed`, `wrong`. Section 3.1 shows only `ask` and `open`. The owner decided on 26 December 2026 to keep these values.
- `interfaces` in a package of a plan is new and optional. Without it code cannot see that a side is planned before its interface contract.

### Goals and interface contracts
- **A package that stands alone has no goal if its `goal` is empty.** An objective has none if it names none, or one that is not in `goals.json`. Both are listed and nothing is refused.
- **The sides of an interface contract name checks of the profile.** There is no second way to run tests. `--check` refuses a side whose check would not run when the contract, its definition or an example changes: otherwise one side could change it and nobody would notice.
- **A file in `contracts/` without `schemaVersion` is not ours.** Other tools use such a folder too. It gets a warning.

## Measured
Windows, 26 December 2026, on a computer where other builders worked at the same time.

| Tried | Result |
|---|---|
| A path against the mandate in the example of the specification | 10 ms in a fresh process |
| A path against 30 mandate paths | 51 ms |
| Three patterns with many stars, against another with many | 0.5 s, refused |
| Every pair of 60 small patterns, against 84 paths | Both readings of a pattern agree in every case |

## Limits
- **A decision record is a file on this device.** Every program that runs as the owner can write one, and another device does not see it. The page on which the owner decides comes in Phase 2, the shared record in Phase 4.
- **`wz state` and `wz claim` do not ask for the approval yet.** What is offered next (R1-10) is told by `core/scheduler.js` since WP3.05 ([0037](0037-scheduler.md)).
- **The limits that need a running objective are only stored:** `unattended`. `maxReplans` and `newDependencies` are kept since WP3.06 ([0041](0041-cards-and-replanning.md)). The share in `budget` is kept since WP3.05, money is not ([0037](0037-scheduler.md)).
- **The order of packages (R3-52) is not judged,** apart from a circle. It comes with WP3.11.
- **`plan.json` still raises the class of a change,** like everything under `.wizzed/`. The exception of section 3.2 is safe only with the controller that alone commits it (WP3.02).
- **Whether a package that uses an interface contract says so** in `interfaces` is not seen by code. Neither is whether the check of a side really tests the interface.
- **A `status` or `proof` can be a false statement.** Code sees the form, not the truth.
