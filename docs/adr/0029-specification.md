# 29. The specification of a change, the current description, and qualities

27 December 2026, work package WP3.03 (R3-10, R3-12, R3-33, R3-53). The specification, sections 3.1, 3.7 and 7, stays the source. How it is used: [Say what changes](../use.md#say-what-changes-and-keep-one-description).

## Interfaces that later packages build on
| Part | Offers | Rule |
|---|---|---|
| `core/behaviour.js` | `readChange` reads the specification of a change, `readArea` one area of the description, `apply` works out the description after a change, `missing` says what it lacks, `checks` gives the final check `wz.behaviour` | The only place that reads these two texts. The packet, the check of drafts and the cases of the skill use it |
| `core/qualities.js` | `ofPlan` reads the strengths of a product plan, `newComponents` says what a contract brings, `readRecord` and `judge` look at a record that compares options | `design` (WP3.04) writes such records and added more lines to the form: [0033](0033-design.md) |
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
- **It works with a person who answers, and without one.** The owner, 28 December 2026: "Wizzed should be able to do both approaches, whether unattended or a person to answer." Only one step differs, the questions. Both ways end in the same two files, and with `approved: false`: an answer in a talk is no yes to a draft that nobody has read yet.
- **Without a sign that nobody can answer, somebody is there.** A question too many costs a minute. A wrong guess that nobody was asked about costs a package.
- **Only a clear yes is `agreed`.** An answer that avoids the question leaves the idea `proposed` or `open`.
- **Two records, because the two ways have different rivals.** The texts that write a specification have no way to ask, and those that ask write no specification. So `skills/origins.json` may name a second record. Each holds its own cases and at most two candidates and is judged alone; together they hold every case once.
- **In a talk the owner is a list of answers, fixed before the first session.** Every text meets the same person, and hears only what it asked for. The owner says what stands in the folder only if somebody asks, and that counts against the text. At the end the owner always asks for the files, so a text that only asks can still win.
- **Four pilots of one round came before the comparisons, and repaired mistakes of the cases, never made them harder.** The explained forms now say what belongs into `goal`, and that something new gets the text about the change too: sessions without a skill had read both the other way. An open question may name what was before, and the date of "next month" is no invented number. The owner in a talk also answers what a session calls open without a question mark. All of these help the sessions without a skill at least as much as ours.
- **The first comparison was stopped after 38 of 72 sessions, because the cases had four mistakes, and began again from nothing.** Every miss of every text was read, and the same question was asked each time: is it the text or the case? Three mistakes had helped ours: the forms did not say that only pairs stand under Changed, nor how an area is named, and the rules of the project asked for a package even for one wrong letter, so that sessions which obeyed them were counted as wrong. One had harmed ours: "no wage goes to somebody else" was not known as the harm that the owner told. All four are repaired for every text, with a planted case for the last one. A real mistake of our text came out too, an unanswered idea inside the sentence of another, and the text now names it. The numbers of the stopped comparison count for nothing.
- **After the first full round of both comparisons one more was fixed in advance as the last, whatever it shows.** Until then our text had been improved twice from what its own sessions left: it asks before it writes, puts its own ideas as questions, names the whole of a quality, and leaves a point open that the owner has to ask others about. More rounds of that kind would only fit the text to these cases. The owner in a talk changed too: they now also answer a proposal ("I recommend 3 days" is heard by somebody who wants 5). Before, only sentences with a question mark or the word open were heard. Played over all kept messages, this brings out more answers mostly for our text, because it recommends something with each question. All texts of the talks ran again from nothing after it. The candidates and the sessions without a skill were not run again in the comparison without a person, since nothing changed for them there.
- **The cases explain the forms of the files in each start folder.** So every text under test knows the same about them, and only the way of working differs.
- **Each brief holds the same five plants:** a proposal with the owner's yes, one that nobody answered, a question that the owner left open, something that does not belong to it, and an event that shows what matters most without saying so. The change of an existing project has a fourth sentence that becomes false, which nobody names.
- **The answers were fixed before any session,** and `test/spec-cases.test.js` shows that each planted fault breaks the answer that looks for it.

## What the last round showed, 28 December 2026
Model haiku, 3 rounds. Records: `test/skills/spec/trials/2026-12-28.json` and `2026-12-28-talks.json`.

| | Ours | No skill | Others |
|---|---|---|---|
| Nobody answers, 6 cases | 134 of 135 | 113 of 117 | agent-skills 121, spec-kit 117 of 135 |
| A person answers, 2 cases | 62 of 63 | 44 of 57 | interview-me 48, grilling 45 of 63 |

- **With a person who answers, the gain is clear.** Two criteria of `boats` hold only with the skill: everything that matters is there, and the right quality is named.
- **Without a person, the gain is small.** One criterion holds only with the skill, the right quality of `photo-names`, and that in two of three rounds. Everything else a session without a skill does as well: the explained forms of the project already carry most of it.
- **Two verdicts were corrected after the result, both for our text.** The pattern for `photo-names` found "any" inside "many photos", so the weaker quality "How fast a run goes over many photos" counted as giving up the photos. The pattern for `boats` did not know "two parties". Counted as the round was fixed, ours had 133 and 61, and without a person the skill was only as good as none. The owner, asked on 28 December 2026 with these numbers, decided: "Correct and rejudge". Both patterns and the same one of `market-till` were repaired, each with a planted case. Then all 96 kept sessions of all texts were judged again: the old patterns gave all 684 verdicts of the records, the new ones changed only these two. No session ran again, and the text of the skill stayed as it was. Only the verdicts and the sum of the cases were written again in the records.
- **The other two misses are real.** One draft of `photo-names` named no quality, and one of `boats` left a yes of the owner as a proposal.
- **The three named risks prove nothing here.** Without a person they never happened without a skill either. In the talks a session without a skill missed one of them once, because it wrote a file of the wrong kind. The skill stays because of the gain.
- **No other text started by itself in any session.** So these results say little about how good the others are once they are used.
- **A person checked three of the specifications (T3-10).** The owner, 28 December 2026, about `market-till`, `guests` and `boats`: "I accept all three". They were told before what stood out: in `boats` the name and the telephone number are called `stated`, but `agreed` would be more exact, and so is the list of boats, which comes from a file of the project.
- **The drafts in `test/skills/spec/trials/drafts/` are those of round 1 of each case,** unchanged and not picked.

## Limits
- **Code sees labels, not whether they are true.** That "stated" was really said, only a person can compare with the words of the owner.
- **Two sentences that say the same in other words count as two.** The final check then asks for the words of the specification.
- **A sentence that became false without a specification is not found by code.** The packet tells the session to look, and the reviewer sees the difference.
- **The qualities are compared by their words.** A record that uses other words for a quality gets the warning that it does not mention it.
