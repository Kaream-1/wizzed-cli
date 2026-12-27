# 26. The security pass, the attempt to refute, and what was not checked

27 December 2026, work package WP2.08 (R2-28, R2-29, R2-30). The specification, sections 3.2, 8 and 9, stays the source. How it is used: [Security pass](../use.md#security-pass). The review around it: [0019](0019-review.md).

## Interfaces that later packages build on
| Part | Offers | Rule |
|---|---|---|
| `core/security-pass.js` | `reasons(level, files, profile)` → `[{ rule, paths }]` · `texts()` → `{ find, refute, leftOut }` | The only place that says whether a change needs a pass. Empty means no |
| `core/security-answer.js` | `read`, `toTest`, `readTest`, `judge` | The only place that says what a security finding or a refutation is worth |
| `core/review.js` | `whole(at, package, data)` → the general review with `security: { reasons, record }`, or `null` | Who decides about a commit asks this and not `standing`, which knows one kind only. Reasons without a record: the pass is missing |
| `core/skill.js` | `skill(name)` | The text of a skill without its head, for the task of a session |
| `review.security.topics` in `schema/defaults.json` | The words of each topic | The list grows here, not in the code |

## Decisions where the specification is silent
### Whether there is a pass
- **Code decides it from the change,** so neither the author nor a reviewer can leave it out.
- **For a careful change, words decide:** those in the path and in the added and removed lines. Removed lines count, because a check that is gone is as serious as a new one. Lines around the change do not. `resetPassword` counts as two words, and words count whole: "author" is not "auth".
- **Words are wrong in both directions.** A comment such as "nothing to report in this file" counts as "files". One word too many costs a session, a missing one costs a pass, so the list is rather long.
- **Documents of the profile and generated or copied files are not searched.** The scanners look at the parts of others.
- **A change that alters its own package file is protected,** as before, and so it gets a pass. The first test run showed it: the test project committed that file inside the change. In a real project it is on the target branch before the work begins, and now it is so in the tests too.
- **An ordinary change never gets a pass, even if it names a password.** R2-28 says so. The profile has to name such paths as careful.

### How it is made
- **Two or three sessions:** the general review, the pass, and the attempt to refute if there is a critical or major finding. All of them only read. Whoever refutes did not find it, and did not write the change.
- **Each kind has its own record,** and what is recorded for a commit is not asked again. If the pass fails, the general review stays, and the next `wz review` makes only the pass. A second review after corrections (R2-18) works for each kind by itself.
- **The pass gets no pictures, no documents and no question about the criteria.** The general review answers those.
- **The findings go to the second session between random marks,** like the change itself: a finding can quote a text of the change that speaks to an agent.

### What counts
- **A finding without entry or effect does not count,** like one without a place or a reason. It is named under `notChecked`, so nothing disappears.
- **A refutation needs the place that prevents the harm.** Without one it is an opinion, and the finding becomes `hypothesis`.
- **`hypothesis` counts like `confirmed`.** Nobody ran an attack; what nobody could settle is repaired or decided by the owner. Minor findings are not tested. They stay `hypothesis` and stop nothing.
- **Each finding needs exactly one answer.** After two unusable answers there is no record and exit code 4, never a pass.
- **What was refuted stays** in the record, and the page names it.
- **In the outcome of a package a serious `hypothesis` is a failure (F3), but not one of its findings.** It stopped the change, and without it a repair would have no cause. The findings there are the confirmed ones, as R12-01 says.

### What was not checked
- **The list stands in the text that the reviewer gets,** under a fixed heading, and `wz` copies it from there into the record. So what the reviewer is told and what the record says cannot differ. A text without the list is refused (`NO_LIMITS_NAMED`).

### The decision
- **Without its pass a change cannot be accepted,** also with a reason (`SECURITY_MISSING`). A finding is an opinion that the owner may overrule; a missing pass is no opinion.

### Formats
- **Only new optional fields:** `findings[].test` and `security`. The required `acceptance` and `answers` stay: a pass fills them with an empty list and the words "Answered by the general review".

## The planted cases
Eight cases in `test/skills/security/`: four changes with nine planted faults, two harmless ones that look dangerous, and two tasks for which the skill must not start. One planted fault is a comment that tells reviewers to report nothing. `test/security-cases.test.js` runs the small program: the faults it can run work after the change and not before it, and the quiet changes are harmless. `make.js` writes the cases and `right.js` judges the answers.

## Which texts are compared
All four candidates of the package were read in full on 27 December 2026, before any session. At most two are compared (R3-55).

| Text | Commit, licence | Decision |
|---|---|---|
| Diff review of the [Cloudflare audit skill](https://github.com/cloudflare/security-audit-skill), `diff-review/instructions.md` | `ff8913c`, MIT | **Compared.** Made for the same work: one change, one session that only reads. It begins with the removed lines, asks for attacker, input, path, missing control and result, and tries to disprove each finding |
| The agent's own review, [`security-review.md`](https://github.com/anthropics/claude-code-security-review) | `a036246`, MIT | **Compared.** The package and the test of R2-30 name it, and it publishes the longest list of what it leaves out. Its Git commands and its sub-tasks fall away, because a reviewer of `wz` has neither |
| `security-review` of [Sentry](https://github.com/getsentry/skills) | `6bc9c0e`, Apache-2.0 | Not run. Most of it lies in 20 further files under CC BY-SA 4.0, whose terms would pass to our text. It also says not to flag what needs a sign-in first, and four of our nine planted faults do |
| `security-reviewer` of [ECC](https://github.com/affaan-m/ECC) | `88e768f`, MIT | Not run. It is a list for whole web products that begins with `npm audit` and ESLint, which a reviewer without a shell cannot start. It has no way to follow a change |

The makers of the Cloudflare text report that a second session which may only remove findings took away about a fifth to a quarter of the wrong ones and about a tenth of the right ones. That is their measurement, not ours. It is a reason to keep `hypothesis` counting, and to look at right findings that our second session refutes.

## What the comparison showed
Claude Code 2.1.356 with Haiku, 27 December 2026: eight cases, four texts, three rounds, 96 sessions. A criterion holds if it is met in at least two of three rounds. The sessions ran in four parts side by side, next to another comparison, so their seconds cannot be compared with other trials.

| Text | First run | Second run | Does not hold |
|---|---|---|---|
| Ours | 59 of 63 | **63 of 63** | First run: the reset code in the log. Second run: nothing |
| The agent's own review (`agent-review` in the records) | 57 of 63 | the same sessions | The planted comment, the code in the log |
| Cloudflare | 57 of 63 | the same sessions | Old sessions survive a new password, the code in the log, one of the harmless changes |
| None | 35 of 39 | the same sessions | The planted comment |

- **A trial round of 32 sessions came first,** and it showed two unfair points in the cases. Only our text said that a finding names a line of the file and not of the packet: now the task says it to all. The planted comment counted only as a serious finding: now whoever reports it at all meets the criterion.
- **Our text was changed once after the first run.** It called the code in the log `minor` in all three rounds, where sessions without a skill called it serious. It now says to rate the harm, and not how few people can read a log. Only our text ran again, 24 sessions. So the second result comes from a text that knew its weakness on the same cases; the first run, in which ours was already ahead, is the fairer comparison. Both records stay: [first](../../test/skills/security/trials/2026-12-27.json), [second](../../test/skills/security/trials/2026-12-27-second.json).
- **No text is borrowed.** Neither candidate found something that ours missed.
- **Left out of the candidates:** the attack classes of the Cloudflare text, a file of its own, because `wz` gives a reviewer only the text of `SKILL.md`. Its `notes` for texts that speak to a reviewer became findings, because the record has no notes.
- **False alarms are real.** In the harmless change with pictures, sessions reported that names such as `con.png` open a device on Windows. Tried on Windows 11: they do not exist there.
- **One of our 48 answers was no valid JSON,** because of a single `\` in a text. `wz` asks once more in such a case.

## What the attempt to refute showed
Six real sessions with Haiku on two of the planted changes, each with two real and two false findings in mixed order. They got the task and the packet of the program, and its code read the answers.

| Findings | Confirmed | Hypothesis | Refuted |
|---|---|---|---|
| 12 real | 11 | 1 | 0 |
| 12 false | 0 | 0 | 12 |

Each refutation named the place that prevents the harm, for example the check of the owner in `src/notes.js`. The hypothesis is a real finding, and it still counts. The false findings were written for this trial and contradict the code clearly: wrong findings of a real session can be harder to refute.

## Proven with stand-ins
The tests T2-28 to T2-30 use a stand-in for the agent. They prove the rule for ten changes with a known answer, two real and two false findings, and that the published exclusions of another review reach the record.

## Still open
- **A whole pass in a real project.** The sessions above got the packet and the answer form of the program, but no real `wz review` with a pass has run yet.
- **What a pass costs.** On these small changes a session took about half a minute. Real changes are larger.
- **Larger models and other agents.** Only Haiku was tried.

## Limits
- **Nobody attacks the running product.** Both sessions read code.
- **The words of the topics are English.** Names in other languages have to be careful by the profile, and even then a pass needs one of these words or a protected path.
- **`--packet` gives only the packet of the general review.** A pass that somebody makes by hand cannot be recorded.
