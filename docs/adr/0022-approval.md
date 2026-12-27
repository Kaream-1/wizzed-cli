# 22. The approval page, the owner's answer, and accepted work on the target branch

27 December 2026, work package WP2.07 (R2-19, R2-20, R2-21, R2-25). The specification, sections 3.3, 4 and 5, stays the source.

## Interfaces that later packages build on
| Part | Offers | Rule |
|---|---|---|
| `core/decide.js` | `decide(…, page)`: shows a page, asks the person, writes the record. `person`, `allowed` | The only place that writes a decision, for every type. Contract, mandate, milestone and plan come in here (Phase 3), and get the person and the qualified reviewer with it |
| `core/accepted.js` | `recognise(at, answers)` → `since`, `landed`, `strange` · `answers(project)` · `newest` · `patchOf` | The only place that says whether a commit of the target branch was accepted. It writes nothing |
| `core/page.js` | `page`, `answer`, `textOf` | The page of one change. `textOf` leaves out the question for a package of an objective, for the milestone page (WP3.07) |
| `details` of a decision of type `change` | `target`, `base`, `branch`, `files` (checksums of the patch of each file), `warnings`, `findings` | A record without `files` is recognised only by its commit, not after a squash |
| `protectedUsers` of a review record | The page shows it as soon as it is there | WP2.11 fills it. Until then the page says `not_run` |

## Decisions where the specification is silent
### The page
- **It comes from the package, the evidence and the review,** never from commit messages or the last words of a session. The first sentence is the goal of the package, the second the beginning of the reviewer's answer. Its first sentence alone was often only "Yes."
- **Two kinds of warnings.** Those marked "!" concern this change; the others say how far the proof reaches in this project, such as a missing CI, or a kind of documentation that a component lacks. Only the first kind keeps `wz` from advising "accept". Otherwise every page of a project without a CI would give the same advice, and nobody would read it. In both cases the advice names the warnings.
- **The page can always be shown,** also before the review. Then it advises against a decision.
- **No claim is needed.** `wz run` gives the package back at its end, and the owner decides later.

### The answer
- **Accepting needs a ready commit and a review that counts.** Returning and rejecting need only a reason, since WP2.14 one from a list ([decision 28](0028-outcomes.md)).
- **The owner may accept against the reviewer, with a reason.** The review is an opinion; a failed check is not, and cannot be overruled here.
- **The page is shown together with the question,** so that `secondsOnPage` measures something.
- **The last answer about a commit counts.** Nothing is changed or deleted.
- **A returned package is open again.** `wz run` starts a session at the returned commit and gives it the reason. A rejected one stays closed until another answer.
- **The platform for the code gives no answer to `wz`.** R2-20 allows a decision there too. Reading one needs an account and a rule for who counts as owner; until then an approval there does not count here.

### Accepted work on the target branch
- **Everything since the first decision is looked at,** and nothing before it: no project begins with Wizzed on its first day. Lines that were written by hand in Phase 0 count as decisions. They are read where they lie, so nothing has to be converted.
- **A squash is compared with the accepted patch,** file by file. If the file was the same before, the line numbers must be the same too. If others changed it meanwhile, only the lines and their surroundings count. The checksums stand in the decision record, so the branch may be deleted.
- **A clean merge that brings a commit without a yes is named too,** together with that commit.
- **An accepted squash belongs to its package.** `core/state.js` counts its commit like one that somebody adopted. Without that the next claim stopped at an "unexplained commit" that the owner had already accepted. The first test run showed this.
- **It is a warning and not an error of `wz state`.** The commit is there already; `wz` detects and does not prevent.

## Measured
**Ten real changes** of the pilot project, 1 to 30 files each, in a scratch copy with a folder of its own for Wizzed (27 December 2026):

| | Shortest | Longest |
|---|---|---|
| Lines of the page | 37 | 41 |
| Lines in a window of 120 columns | 37 | 44 |
| Lines in a window of 100 columns | 39 | 47 |
| Warnings, of these marked "!" | 5, 0 | 7, 2 |

- **What was real and what was not.** The changes, the tests and the type check were real. The scanners, the reviewer and the wording of the criteria were stand-ins, with up to 3 findings and 6 criteria. A page for an ordinary change with many more of them is longer: nothing is left out of parts 5 and 6.
- **`wz` advised "accept" for four of the ten.** Five had a tested file and no new test, as the profile of the trial called every file tested, also the texts. One of these five was also protected, because it changed the product plan.
- **The tenth had 2,111 changed lines.** That is more than one review reads, so it had no review and the page advised against a decision.
- **The first page showed two faults,** both repaired before the measurement: documentation that the whole project lacks was marked "!", and of the reviewer's answer only "Yes." was left.

## Limits
- **A program that runs as the owner can write a record,** or play a terminal. The refusal holds for sessions that say who they are and for everything without a terminal. The isolation comes in Phase 5.
- **A "rebase and merge" with several commits is named as not accepted.** With one commit it is a squash.
- **A squash is named as not accepted if others changed lines within three lines of it** in the meantime, or if a conflict was solved by hand. Then somebody has to look, which is the safe side.
- **`wz run` does not show the page by itself** and does not start the review. That comes with the repair loop (WP2.06).
- **Known findings** are only counted from `.wizzed/known-findings.json` on the target branch. The list itself comes with WP2.09.
- **Decisions are files on this device** until Phase 4.
