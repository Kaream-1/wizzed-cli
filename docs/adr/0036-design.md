# 36. The skill `design`, what a design has to answer, and scored examples

28 December 2026, work package WP3.04 (R3-11, R3-28 to R3-32, R3-50, AR-12). The specification, sections 3.8, 7 and 7.1, stays the source. How it is used: [Decide how it is built](../use.md#decide-how-it-is-built).

## Interfaces that later packages build on
| Part | Offers | Rule |
|---|---|---|
| `core/design.js` | `read` and `judge` look at a decision record, `readThreats` at the threat model, `opens` says whether a design changes who could attack, `forReview` names the decisions that only a reviewer can keep | The only place that reads these lines and tables. `wz objective --check`, the review and the cases of the skill use it |
| `schema/defaults.json`, `design` | The words under "Brings", what each one asks for, the five attempts and the seven failures | A new delicate kind is a row here, not code |
| `core/qualities.js` | `optionsOf(options, text)`: which options a line such as "Chosen: B" can mean | Both judges use it, so they never disagree about it |
| `core/kept.js` | The check `["wz:decision-rules", "<file>", …]`. `engines/wrappers/rules.js` speaks with the engine | Only the wrapper knows the program. A project with a tool of its own language keeps that as its check |
| `core/scored.js` | The check `["wz:scored-examples", "<file>"]`, by words or with a `judge` of the project. `toJudge` is the text of the trial below | The examples stay in our own format, so another program could take its place. Another text for the judge needs the trial again |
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

None of the three ran against ours. The sessions that were allowed went into the comparison with no skill. So it is **not** shown that ours is better than these.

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

## The second comparison, 28 December 2026: better than none, and spoiled in three sessions
The same model, rounds and cases, from nothing, with the changes above. Record: `test/skills/design/trials/2026-12-28-second.json`, joined from five parts in the same way.

| | Ours | No skill |
|---|---|---|
| All five cases, as judged on that day | 99 of 123 | 88 of 108 |
| Read again with the repaired reader, without the three sessions that were cut off | 94 of 96 | 94 of 108 |
| The same, only the answers about the three designs | 73 of 74 | 82 of 96 |

- **The first row is the result, and it does not pass.** Four criteria were not met in most rounds: the form for payments, and for the answers of a model the start, the form and the tables. Only with the skill: the form for pictures, the tables and the order of the work for payments, and the order of the work for answers.
- **The computer slept for 28 minutes in the middle.** Three sessions were cut off by that, all of them with the skill: round 1 of `paid`, `answers` and `where-kept`. The record says `timeout` for them, and they count as not met. This was written down before the later rounds with the skill were known. Each of the four criteria misses its majority by one round, and one of the two that failed it is such a session.
- **The reader refused what is clear.** Seven designs wrote `Kept by: check:a, check:b`, one put the files behind the reason on the same line, and one put a remark behind the check that scores the examples. All three are read now. "check:unit, but not for pages" is still refused, because it limits the check. This met both columns.
- **The case `honest` was wrong once, in the column without the skill:** risks stood further in below the point "not yet accepted by the owner:", and the case looked at each one alone. It was seen after the first session, and the right reading was fixed before the others were known. **So no prevented risk is claimed here,** although the program that prints the record names some.
- **The second and third row were made after the result was known,** so they prove less than the first.
- **What our text really missed,** in the sessions that were not cut off: one design wrote "risk: R1" instead of the sentence, and one session started a skill about the model in place of ours. Both places in the text are clearer now.

**So the text, the cases and the reader changed,** and both columns ran a third time from nothing.

## The third comparison, 28 December 2026: the skill passes
The same model, rounds and cases, with the changes above, fixed before the first session. Record: `test/skills/design/trials/2026-12-28-third.json`, joined from five parts in the same way. No session was cut off.

| | Ours | No skill |
|---|---|---|
| All five cases | 120 of 123 | 89 of 108 |
| Only the answers about the three designs, without "started" | 95 of 96 | 77 of 96 |

- **It passes:** each criterion was met in most rounds. Five of them hold only with the skill: the qualities and the threat model for pictures, the threat model and the order of the work for payments, and the order of the work for answers. None is worse with it.
- **The order of the work is the clearest gain:** right in 6 of 6 plans with the skill, in none of 6 without it.
- **What was still missed with the skill:** one design for pictures left an answer open, and in 2 of 9 sessions the skill did not start by itself. It started in none of 6 where it should not.
- **No prevented risk is claimed.** The program that prints the record names some, but no session without the skill took such a risk either.
- **It is the third try with the same five cases,** and the text was improved after the first two. So the result is a little too good for cases that nobody has seen. Real projects have to show the rest.

## The engine for rules: ast-grep 0.51.4
The owner said yes on 28 December 2026. It is the engine `rules` ([0006](0006-engines.md)), 17 MB to fetch on Windows and 9 MB on Linux. It found all four planted breaks in three languages, with the message that names the right way, and was quiet on right code, on a comment and on a text with the same words. It needs no network. Three weaknesses are published; all of them are repaired since 0.51.1. Program code that the settings file of a project names is not loaded: a planted case holds that.

**On Linux it is the build for glibc.** The one for musl is not whole by itself, unlike many others of that name: it needs the loader of musl, and Ubuntu could not start it. The test round on Linux showed that.

**A project calls it through `["wz:decision-rules", "rules/page.yml"]`** (`core/kept.js`), not directly. Called directly, 0.51.4 let these pass, each with the result 0:

| What was tried | Now |
|---|---|
| A comment `ast-grep-ignore` above the line | Found, and the message says that a comment does not switch the rule off |
| A file `.ignore` that names the folder | Found |
| A rule without `severity` | Every place that is found fails |
| A rule whose path fits no file | Still passes, because the code may come later. The output says that it looked at no file |

## Scored examples: own code, Promptfoo or DeepEval
**First trial:** the sample assistant of `test/assistant-app.js`, once right and once with each of its four planted faults.

| | Finds | Quiet on the right one | Size | Sends something |
|---|---|---|---|---|
| `core/scored.js` | 4 of 4 | Yes | Part of `wz` | Nothing |
| Promptfoo 0.126.0 | 4 of 4 | Yes | 665 MB | Yes: with every documented switch off, each run still called `r.promptfoo.app` with the event "telemetry disabled" |
| DeepEval 4.3.7 | 4 of 4 | Yes | 102 MB, and Python | With its switches off nothing; otherwise to `us.i.posthog.com` |

**Promptfoo is out** (the owner, 28 December 2026): it contacts its maker even with its switches off. It is also the largest of the three and found nothing more.

**Second trial, without a model:** `test/free-answers.js`, 48 answers in free wording to eight questions, half of them right. The answers and what a careful author expects were written and committed before a program judged them. Both programs got the same expected words.

| | Right ones accepted, of 24 | Wrong ones refused, of 24 | Judging | The whole program |
|---|---|---|---|---|
| `core/scored.js`, as it was | 12 | 11 | 3 ms | 0.8 to 1.1 s |
| DeepEval 4.3.7, pattern match | 12 | 11 | 0.1 s, and 4 s through its own `evaluate` | 25 to 35 s |
| DeepEval 4.3.7, pattern match with word borders | 12 | 13 | 0.1 s | 51 s |
| `core/scored.js`, repaired afterwards | 14 | 13 | 16 ms | not measured again |

- **Without a model the two are equal, and both are poor at free wording.** The first three rows miss mostly the same answers. Words cannot see that "Only 14 days. The 30 days on our old poster no longer count" is wrong.
- **The repair came after the result was known,** so its row proves less. "130 days" no longer counts as "30 days", and a curly apostrophe is an apostrophe.
- **The times were taken on a busy computer,** so only their relation says something: DeepEval needs 23 to 49 seconds only to load.
- **DeepEval sent nothing with `DEEPEVAL_TELEMETRY_OPT_OUT=1`:** a hook inside Python wrote down each attempt to connect, and there was none. Without the switch the same hook saw one, to a closed port that stood in for its maker.
- **One person wrote questions, answers and expected words,** and knows our program. That can favour either side.

**Third trial, with a model as judge:** the same 48 answers, the model haiku, the same rule for each kind and the same three steps for both. The owner allowed exactly 48 calls for each program. All were made, one for each answer, and none failed. Our own text for the judge was fixed before its first call.

| | Right ones accepted, of 24 | Wrong ones refused, of 24 | To load | Each answer |
|---|---|---|---|---|
| DeepEval 4.3.7, `GEval` in its strict mode | **24** | **24** | 14 s | 3.8 s |
| Our own code with a model as judge | **24** | **24** | 0.6 s | 4.0 s |
| `core/scored.js`, repaired, without a model | 14 | 13 | | 16 ms for all |

- **Our own code with a model as judge is chosen** for answers in free wording (the owner, 28 December 2026: "Choose by the result"). It is as good, loads faster and needs no engine: DeepEval would bring about 102 MB and a Python of its own. The gain comes from the model, not from the program around it.
- **It is built in as an option, `judge`.** The project names the command of its model, so `core/` knows no maker. Code still looks at sources, forbidden words, runs and pass mark, and what it refuses costs no call. No clear verdict fails the check.
- **A judge costs one call for each answer at each run,** and the answers go to the maker of that model. That is why it is an option and not the rule.
- **What this does not show:** other models, other languages, or how often a judge changes its mind. One run, 48 answers, one person who wrote them. Our run came second, after it was known that the rules and steps work.
- **DeepEval itself connected to nothing** in this trial either.

## Limits
- **Code sees that a question was answered, not whether the answer is good.**
- **Without a judge, an answer in other words than the example allows counts as wrong, and a wrong answer that holds the right words counts as right.** Several wordings can be given for each part, and `never` names wrong ones.
- **A rule sees the code that Git knows or could take in.** What `.gitignore` leaves out is not looked at, also if somebody added it by force.
- **The forbidden attempts and failures are tried here on sample programs.** In a project its own checks have to do it.
