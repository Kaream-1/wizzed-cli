# 48. Decisions, deviations and the scope stay visible

29 December 2026, work package WP3.10 (R4-37 to R4-41). The specification stays the source, sections 3.10 and 3.11. It builds on [0025](0025-objective-branch.md), [0042](0042-cards-and-replanning.md) and [0044](0044-assumptions.md).

## Interfaces that later packages build on
| Part | Offers | Rule |
|---|---|---|
| `core/decision-register.js` | `at`, `build`, `conflicts`, `touching`, `about`, `judge`, `settledBy` | The register is worked out from the records each time. Nobody keeps a second list |
| `core/deviations.js` | `read`, `seen`, `authority`, `weigh`, `added`, `at` | Only `integrate()` of `core/objective-branch.js` stores records |
| `core/scope.js` | `compare`, `cardsFor`, `last`, `lines` | It counts and compares, and stops nothing. The journal keeps each result as the note `scope` |
| `core/trace.js` | `serving`, `trace`, `reviewsOf`, `text` | It only reads |
| `core/patterns.js` | `overlap(one, other)` | If the answer would take too long it is yes, so no contradiction is overlooked |

## Decisions
- **A record belongs to the register once it has a topic.** Older ones without it are history. Without a status a record counts as active, because somebody decided it. What an active record replaces no longer holds, whatever its own line says, so nobody has to change old files.
- **Two contradicting decisions hold back only the work on their common files,** and only packages of an objective. A single package has no card and is not held.
- **The owner's answer to that card changes no file.** The card and the answer put one of the two records aside.
- **The contract is always the owner's.** A changed goal lies inside the mandate, because the package was allowed there. For a decision or an interface contract the place of its file decides.
- **Code sees two kinds of deviation by itself:** a changed interface contract and a changed active decision that the package does not name in its paths. The reviewer names the other two. A reviewer who does so does not change the verdict: the merge asks for the record.
- **The record gets a commit of its own before the merge,** so it stays if the package is taken out and comes back.
- **A session gets a package back at most twice in a run** for a missing or refused record. Then the package stops alone.
- **"Deviation:" without a kind in brackets keeps its meaning:** the package cannot work as planned ([0033](0033-failures-and-stops.md)).
- **The first plan is each milestone as it was when it was first planned in full.** A rough one has no packages to compare with. Lines are compared only when all packages of the first plan are in, because nobody knows before how many it needs.
- **Growth is asked about once for each further third.** The card holds nothing. The answer "stop here" lets nothing new begin until the owner approves a newer contract.
- **At a milestone the check of each criterion runs again at exactly its commit.** What fails is open again, and the package that repairs the milestone names it. What only a session or a person can see is called not proven, not passed.

## Limits
- Two decisions about one subject under different topics are not seen. A warning names similar topics.
- New parts are read from the files that name them. For formats that `wz` cannot read as fields, only the changed file is named.
- The trace finds evidence and reviews only on the device where they were made.
