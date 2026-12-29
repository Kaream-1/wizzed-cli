# 46. The product plan as work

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
- **An unclear place is compared with the findings of the review.** That gives the number that decides whether this test stays (section 14 of the specification).

### The answer
- **A plan with a fault cannot be accepted.** Without the two looks, or with findings, it needs a reason.
- **After a return** the owner's words are worked in, the plan is checked and reviewed once more, and there is a new page.

## Limits
- **The step 9 of the workflow, the work itself, is not started by `wz` yet.** The understanding test of a later phase before it starts is a command, `wz plan --understand <phase>`, that somebody has to call.
- **Sources have to be text.** A document in another format is named as not read.
