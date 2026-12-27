# 29. The specification of a change, the current description, and qualities

27 December 2026, work package WP3.03 (R3-10, R3-12, R3-33, R3-53). The specification, sections 3.1, 3.7 and 7, stays the source. How it is used: [Say what changes](../use.md#say-what-changes-and-keep-one-description).

## Interfaces that later packages build on
| Part | Offers | Rule |
|---|---|---|
| `core/behaviour.js` | `readChange` reads the specification of a change, `readArea` one area of the description, `apply` works out the description after a change, `missing` says what it lacks, `checks` gives the final check `wz.behaviour` | The only place that reads these two texts. The packet, the check of drafts and the cases of the skill use it |
| `core/qualities.js` | `ofPlan` reads the strengths of a product plan, `newComponents` says what a contract brings, `readRecord` and `judge` look at a record that compares options | `design` (WP3.04) writes such records. It changes the form here or not at all |
| `core/drafts.js` | `look(at)` → `{ packages, specifications, errors, warnings }` for what is new or changed against the target branch | `wz objective --check` shows it. It never says that something is approved |
| `unsourced(line)` of `core/product-plan-check.js` | The first number of a line without a source, or `null` | The product plan and a specification use the same rule |

## Decisions where the specification is silent
### Reading
- **These texts are known by their form,** as the product plan is. A specification is known by one of the headings Added, Changed and Removed, and only because a package names it as its `source`: a list of changes for users often has the same headings. A record that compares options is known by its table, wherever the project keeps it. A source of another kind is left alone.
- **A sentence is an entry of a list, and its label is the last bracket.** After the label there can be more, such as who said it and when.
- **The label covers the numbers of its sentence,** as in the product plan. Every other number of the text needs a source in its line, or a mark that it is a proposal or open.
- **A changed sentence is written twice,** "Before" and right after it "Now". Only so can code see whether the text fits to what is there. Two sentences are the same if only spaces, emphasis or the last full stop differ.
- **`replaced` is refused in a specification.** What was replaced cannot be built any more. `open` is allowed and listed.

### Comparing
- **A draft is compared with the description on the target branch,** not with the one beside it: a branch that is finished has changed its own already.
- **The packages of a plan are compared one after the other.** The second change begins where the first one ends.
- **What was merged is history.** A specification that did not change is not looked at again, so the description may move on.
- **An area without a file is no fault.** Nobody has to describe an existing project first. "Before" and "Removed" cannot be compared then, and the area gets its file with this change.
- **The package must be allowed to touch the file of the area.** Otherwise its session could not do what the final check asks for.

### The final check
- **`wz.behaviour` runs if a package of the commit names a specification.** It fails if a sentence is missing in the description, if an old one still stands there, or if a sentence of an area that the change concerns has no label. Without a specification nothing is asked: a small change touches the description only if a sentence became false, and that only a reader can see.
- **It is not in the profile,** like the other checks of `wz`. So nobody can forget it, and an existing project notices nothing until its first specification.

### Drafts
- **`approved: true` in a draft is a warning and no error.** A branch that brings the owner's yes looks the same. Nothing is granted by it: only the target branch counts, so no command offers such a package.
- **One package alone can be checked by its name:** `wz objective --check <package>`. For one small package there is no contract to ask for.

### Qualities
- **At most three, each with a number or a proof, and one that may be weaker.** More than three is a fault. A product plan without the table gets a warning only, because plans from before and plans that were taken over have none.
- **A component is new** if the target branch does not know it, or if no file lies in it yet. Only then a contract is asked for its qualities.
- **A reason stands behind the quality:** "Accepted: <quality>, because …", with at least three words. Whether it is a good one is for the reviewer.
- **A quality that no option mentions is a warning.** It may not matter for this choice.

### The skill
- **The cases explain the forms of the files in each start folder.** So every text under test knows the same about them, and only the way of working differs.
- **Each brief holds the same five plants:** a proposal with the owner's yes, one that nobody answered, a question that the owner left open, something that does not belong to it, and an event that shows what matters most without saying so. The change of an existing project has a fourth sentence that becomes false, which nobody names.
- **The answers were fixed before any session,** and `test/spec-cases.test.js` shows that each planted fault breaks the answer that looks for it.

## Limits
- **Code sees labels, not whether they are true.** That "stated" was really said, only a person can compare with the words of the owner.
- **Two sentences that say the same in other words count as two.** The final check then asks for the words of the specification.
- **A sentence that became false without a specification is not found by code.** The packet tells the session to look, and the reviewer sees the difference.
- **The qualities are compared by their words.** A record that uses other words for a quality gets the warning that it does not mention it.
