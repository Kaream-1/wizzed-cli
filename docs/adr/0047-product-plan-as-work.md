# 47. The product plan as work

28 and 29 December 2026, work package WP3.12 (R3-39, R3-40, R3-41, R3-43, R3-49). The specification, sections 3.12 and 7.3, stays the source. How it is used: [Plan a whole product](../use.md#plan-a-whole-product). The plan as code: [0020](0020-product-plan.md).

## Interfaces that later packages build on
| Part | Offers | Rule |
|---|---|---|
| `core/product-plan-draft.js` | `draft(at, words, { answers, whole, signal, run })` | Goes on until it needs the owner: `too-small`, `questions`, `ready` or `accepted` |
| `core/product-plan-review.js` | `review`, `understand(at, { commit, plan, phase })`, `newest`, `carry` | `understand` takes any phase, so a later one can be tested before it starts |
| `core/product-plan-page.js` | `page`, `answer`, `which` | The only place that writes the owner's answer to a plan |
| `workflows/product.json` | The steps as data | |

## Decisions where the specification is silent
### Writing
- **A session writes files in a clean copy,** and code takes over only the files of the plan and the journeys. A phase is too long for an answer in JSON, and nothing else that a session writes can reach the repository.
- **The texts of the sources stay on the device.** The branch holds their names, the statements that were taken from them, contradictions, questions and assumptions, in `.wizzed/plan-draft.json`. So another device needs the files again.
- **"Read to its end" is compared:** the session gives the last line of each source, and code compares it. That shows that the end was reached, not that everything was understood.
- **The IDs cannot collide,** because each phase has its own number in them. The outline fixes the scope items, and code compares each phase with it.
- **An empty file of answers is no yes.** Then the recommendations stand in the plan as open decisions.

### Looking
- **A look belongs to the words of the plan,** not to its commit, so a new index does not end it.
- **After the last repair the look is carried over** with a list of what changed since, and the page says that nobody looked again. Another look after each repair would never come to an end.
- **The understanding test has a third session that compares.** Code cannot see whether two texts in free words mean the same. Code numbers each choice and question that changes the outcome, and each one has to land in exactly one unclear place.
- **The three texts lie beside the skills,** as `skills/plan-review.md`, `skills/plan-understand.md` and `skills/plan-compare.md`, and not in the folder of the skill `review`: the record of real sessions belongs to the exact text of that folder (as in [0040](0040-milestone.md)).
- **An unclear place is compared with the findings of the review.** That gives the number that decides whether this test stays (section 14 of the specification).

### The answer
- **A plan with a fault cannot be accepted.** Without the two looks, or with findings, it needs a reason.
- **After a return** the owner's words are worked in, the plan is checked and reviewed once more, and there is a new page.

## Measured
29 December 2026, real sessions with the planted plans of `test/plans/crates`, started by `Tools/try-plan.js`. A session compared the findings with the planted list.

| Trial | Needed | Result |
|---|---|---|
| Review of a plan with ten faults, two of each kind | 8 | 10, each with its right kind, and one real fault that nobody had planted. 132 seconds |
| Understanding test of a phase with ten unclear places, first text | 8 | 10, and 4 more |
| The same phase without them, first text | at most 2 | 6: rare input such as control characters and Unicode forms |
| The unclear phase, second text | 8 | 8, and 3 more. Missed: a limit without its number; what happens without the file was set aside |
| The clear phase, second text | at most 2 | 0 |

So a point that nobody would notice in the use that the plan describes no longer counts. The comparing session can set it aside, and the record keeps it with its reason. The second text finds less than the first one and only just enough.

**Drafting the plan of a shop** (`test/plans/shop`, the talks and the answers of an owner who roasts coffee alone). Compared with `points.json`:

| Point | Wanted | Result |
|---|---|---|
| Accounts; card in advance against the invoice of one restaurant | named as contradictions | both, with the words of both places |
| Subscription | stays out | under "Never", with the reason |
| Postage | the later change of mind is named | yes |
| Cancelling, which the owner left open again in the answers | a decision of the owner | yes, with a recommendation; no button is planned |
| Currency, language | assumptions | yes |
| The hour on Monday evening | assumption | asked as a question instead |

| Look at this plan | Result |
|---|---|
| Review, first look | 8 findings: 7 contradictions, and one thing too much for one roaster (nobody had compared a rented shop) |
| Review, after one repair | 8 smaller ones, which stay for the owner |
| Understanding test of phase 1 | 29 unclear places, and the review had named none of them. Nine wait for a decision of the owner that the plan already names; most of the others are cases such as a refund without a withdrawal, for which the plan had no way |
| After its repair | 4 are left, each a decision of the owner; one requirement more, 26 changed. The whole draft came to its end, `ready` |

So the two looks find different things. That speaks for keeping the understanding test (section 14 of the specification); two more product plans decide it.

The trial showed a fault: the task named the form of `journeys.json` without its required fields and allowed to leave the file out, so it was left out. Now the whole form stands in the task, and the first phase is not accepted without the file. The answer `open` repeated decisions of the plan and spoke about the work, 41 points in all; the instructions now say what belongs there.

**Drafting the plan of a data pipeline** (`test/plans/pipeline`), up to its first phase, with the repaired instructions:

| Point | Result |
|---|---|
| The contradiction that nobody pointed out: raw files stay for ever, but a correction overwrites them | named, asked, and the owner is told to copy the files until the product runs |
| Questions | 10, the most that is allowed; two of them ask for sample files and for the form of the ministry |
| Two answers that the owner put off | stay decisions of the owner, each with what waits for it |
| `open` | 9 points, each something to do or to know, and none about the work of the session |
| `journeys.json` | written at the first try in the right form: 3 users and 12 journeys, those of the second phase too |
| Size of the first phase | 32 requirements in 22 packages |

**Drafting the plan of a desktop tool** (`test/plans/desktop`, a photographer who chooses pictures), up to its first phase:

| Point | Result |
|---|---|
| Questions | 6 |
| The idea of the assistant that the owner refused (finding unsharp pictures) | under "Never" |
| Pictures of another camera, left open in the answers | stays a decision of the owner; the program counts these files and reads none |
| `open` | 8 points, the first one that nobody has yet seen a real file of the owner's older camera |
| `journeys.json` | 2 users and 12 journeys |
| Size of the first phase | 45 requirements in 19 packages |

So both repairs hold with real sessions. The review and the understanding test were not run on the plans of the pipeline and the desktop tool.

**Faults between the parts of a phase.** On 31 December 2026 phase 1 of the three sample plans was read again. Each part was right alone, and five faults lay between them: a failure that no requirement asked for, an end of the phase that scope and specification named differently, an access from outside that stood only under "Entry", things that are built and that the scope did not show, and a limit that hardly fits the expected amounts. The step `phase` now holds these five pairs against each other before it answers, and the review does the same afterwards. The five faults are planted in `test/plans/crates/lessons.json`; `node Tools/try-plan.js crates lessons` tries them.

| Review of the five planted faults, one session each | Found |
|---|---|
| Text before | 2. A third, the access from outside, only as something that no source mentions |
| Text with the five pairs | 4, each with its right kind |
| Text with the five pairs, planted place of the fifth fault sharpened | 5 |

In the first two rows nothing found the fifth fault, what the scope does not show: the feature still stood in two other places of the scope, so the plant was weak. It was sharpened for the third row; the text before was not tried again on it.

The three samples then got phase 1 written once more with the new text, from the saved architecture, one session each, valid at the first try:

| Sample | Requirements, before and after | Packages, before and after | Seconds |
|---|---|---|---|
| pipeline | 32, 38 | 22, 19 | 549 |
| desktop | 45, 47 | 19, 18 | 443 |
| shop | 58, 66 | 26, 29 | 688 |

An agent, not a person, read the three results against the five pairs: none of the five faults came back. It compared one row of the failure tables in full with its requirement; of the others it saw only that each names one. One session for each sample shows that the text can work, not how often it does.

**The price.** The plans did not become shorter: each has more requirements, the shop also three more packages, and the part "Limits" of desktop and shop calculates more than an owner needs. A sentence that asks only for the amounts that nearly do not fit is not decided; it needs a trial of its own.

## Limits
- **The step 9 of the workflow, the work itself, is not started by `wz` yet.** The understanding test of a later phase before it starts is a command, `wz plan --understand <phase>`, that somebody has to call.
- **Sources have to be text.** A document in another format is named as not read.
