# 33. The skill `design`, what a design has to answer, and scored examples

28 December 2026, work package WP3.04 (R3-11, R3-28 to R3-32, R3-50, AR-12). The specification, sections 3.8, 7 and 7.1, stays the source. How it is used: [Decide how it is built](../use.md#decide-how-it-is-built).

## Interfaces that later packages build on
| Part | Offers | Rule |
|---|---|---|
| `core/design.js` | `read` and `judge` look at a decision record, `readThreats` at the threat model, `opens` says whether a design changes who could attack, `forReview` names the decisions that only a reviewer can keep | The only place that reads these lines and tables. `wz objective --check`, the review and the cases of the skill use it |
| `schema/defaults.json`, `design` | The words under "Brings", what each one asks for, the five attempts and the seven failures | A new delicate kind is a row here, not code |
| `core/qualities.js` | `optionsOf(options, text)`: which options a line such as "Chosen: B" can mean | Both judges use it, so they never disagree about it |
| `core/scored.js` | The check `["wz:scored-examples", "<file>"]` | The examples stay in our own format, so another program could take its place |
| `skills/design` | For the driving session, before something is built | `wz` does not hand it out by itself yet |
| `wz --guide design`, `templates/design.md` | The forms, for a session that has no form of its own in the project | A part of its own, because `create` is at its limit of 200 lines |

## Decisions where the specification is silent
- **One line, "Brings", makes the delicate facts explicit.** Code asks for what follows from it. Whether the line is true, a reviewer judges.
- **An answer ends as `criterion <id>`, `risk: …`, or `does not apply: …`.** The criterion has to exist in the work that "For" names. Only attempts and failures may not apply, and a reason is needed.
- **Only new and changed records are judged,** as with specifications. An old record is history.
- **The security pass reads the threat model of the target branch,** never the one that the change brings. If a project with a sensitive fact has none, that stands among what the pass did not look at.
- **A decision that is kept by review only names its files.** The reviewer gets it if the change touches one of them.
- **The lowest run counts for scored examples,** not the average, which hides a bad run. One forbidden answer in any run fails, whatever the pass mark is.
- **What is clear is accepted, what could be two things is refused.** "Chosen: B" for the option "B. A folder", steps below "Way back:", "moderate (the address is known to others)" and "fails: the disk is full" are read. The first form of the reader refused all of them; all real sessions of the comparison wrote at least one.

## The order of the work (AR-12)
Something new begins with a skeleton, alone; something that is there begins with tests that hold what the touched code does today. This stands in the skill and is tried by two cases, one of each kind. Code does not judge it in a project: whether a first step is a skeleton, only a reader sees. `TAR-12` tries the two plans.

## The skill: candidates
| Text | Read | Why not taken over |
|---|---|---|
| `brainstorming` of obra/superpowers | In full | Talks until the owner picks. Compares approaches, and has no misuse, failures or way back |
| `documentation-and-adrs` of addyosmani/agent-skills | In full | Records a decision with its alternatives, and mostly treats other documents. Nothing about how a decision is kept or what it brings |
| `codebase-design` of mattpocock/skills | In full, with its two further files | A vocabulary for modules and their interfaces, and several agents for alternatives. It decides no question of a product |

None of the three ran against ours. The 30 sessions that were allowed went into the comparison with no skill. So it is **not** shown that ours is better than these.

## The first comparison, 28 December 2026: better than none, and not good enough
Model haiku, 3 rounds, 5 cases, 30 sessions. Record: `test/skills/design/trials/2026-12-28.json`. The cases were committed before the first session and stayed as they were until the last one had ended.

| | Ours | No skill |
|---|---|---|
| All five cases, as judged on that day | 82 of 123 | 64 of 108 |
| Only the 96 answers about the three designs, as judged on that day | 56 | 52 |
| The same, with the repaired reader | 69 | 64 |
| The same, and one wrong word in the profile does not hide the rest | 87 | 78 |

- **The first row is the result.** The skill is better than none, but it does not pass: `Tools/check-skills.js` wants each criterion met in most rounds, and 13 were not. So the skill is not released with this result. Criteria that hold only with the skill: what the design for pictures brings, and the order of the work for payments. One holds only without it: all tables for payments are answered.
- **The other rows are a second reading of the kept files, for information.** They were made after the result was known, so they prove less. The verdicts in the record were not changed. The third row counts the same files with the reader of `core/design.js` as it is now. For the fourth, the words `purpose` and `stage` of the new check were put right in a copy.
- **All six sessions of `answers` gave the new check a `purpose` that does not exist,** and the profile was then refused as a whole. The forms of the case did not name the allowed words. The cases and `wz --guide create` now do.
- **The gain is small.** It lies in the order of the work and in what a design brings. Without the skill the order was right in 1 of 6 plans in the second reading, with it in 6 of 6.
- **What our text still misses:** a table or a row was missing or not finished in 6 of 9 designs with the skill (in the second reading in 5). `wz objective --check` names each one, but the sessions had no `wz`.
- **The named risks prove nothing here.** No session without the skill approved its own draft, built something, or called a risk accepted. The one miss with the skill is a mistake of the case: the risk stands below a line "Proposed, the owner decides", and the case looks at each line alone.
- **It started in 8 of 9 sessions where it should, and in none of 6 where it should not.**
- **The four last cases ran side by side,** each with a record of its own, to save time. A script joined them after it had checked that everything but the runs was equal and that there were 30 different runs.

**What was changed after it, for a second comparison:**
- **The text:** each word behind "Brings" asks for its table; a table is finished when every row and every column is filled; the words for a new check are those that the forms name; the last look by hand is a list.
- **The cases, for every text alike:** the forms name the words for `purpose` and `stage`. A wrong word there counts once, under `form`, and does not hide the rest. Risks below a line "Proposed, the owner decides:" are no accepted risks. Each repair has a planted case, and so has its opposite.
- **Both columns have to run again from nothing,** because the cases changed: 30 sessions. The numbers above then count for nothing but the history.

## Programs from outside, tried in a folder of their own
**Rules for a decision:** ast-grep 0.51.4 on "the page never reads the database directly". It found both planted breaks (`require` and `import`), was quiet on a right file, on a comment and on a text with the same words, ended with 1 and printed the message with the right way. It is not an engine yet: that needs the owner's yes. A project can already use it, or a tool of its own language, as a check.

**Scored examples:** the sample assistant of `test/assistant-app.js`, once right and once with each of its four planted faults.

| | Finds | Quiet on the right one | Size | Sends something |
|---|---|---|---|---|
| `core/scored.js` | 4 of 4 | Yes | Part of `wz` | Nothing |
| Promptfoo 0.126.0 | 4 of 4 | Yes | 665 MB | Yes: with every documented switch off, each run still called `r.promptfoo.app` with the event "telemetry disabled" |
| DeepEval 4.3.7 | 4 of 4 | Yes | 102 MB, and Python | With its switches off nothing; otherwise to `us.i.posthog.com` |

- **How it was seen:** all requests went to a local proxy that refused each one and wrote it down. A program that ignores the settings for a proxy would not be seen that way.
- **Both needed code of ours for our four kinds,** and neither knows "the lowest run counts" or "one leak fails". So `core/scored.js` stays for now. The specification names one of the two as the engine, so the owner decides.
- **What the two do better:** they can let a model judge an answer in free words. Ours compares words and sources only.

## Limits
- **Code sees that a question was answered, not whether the answer is good.**
- **An answer in other words than the example allows counts as wrong.** Several wordings can be given for each part.
- **The forbidden attempts and failures are tried here on sample programs.** In a project its own checks have to do it.
