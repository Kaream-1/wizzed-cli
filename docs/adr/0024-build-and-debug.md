# 24. The skills `build` and `debug`

27 December 2026, work package WP2.04 (R3-06, R3-07). The specification, sections 3.12 and 7.1 to 7.4, stays the source. How texts are compared: [record 15](0015-skill-tests.md).

## Interfaces that later packages build on
| Part | Offers | Rule |
|---|---|---|
| `core/skill.js` | `skill(name)`: the text of a skill of this release, without its head | The only way in which `wz` gives a skill to a session. It goes into the task as text; no session loads one by itself |
| `skills/build` | The last part of each task of `wz run`, behind the packet | It does not count for the 6,000 tokens of the packet: a longer skill must not make a package too large |
| `skills/debug` | For the diagnose session ([0033](0033-failures-and-stops.md)) | It has rules for a session that may not change anything |
| Line `Deviation:` in a commit message | `deviations` in the packet and the handoff, like `Decision:` and `Trap:` | It says that the package itself is wrong. The commit may be empty |
| `code` of a case, `lines` and `refused` of a run, `--keep` | For questions like "does this rule save code?", and for looking at what a session really left | `docs/develop.md`, "Skills" |

## Decisions where the specification is silent
- **A deviation stands in a commit message,** not in the package file. For its own session that file lies outside the package, so a note there would stop the push.
- **The process table stands in the skill in plainer words.** T3-06 compares it row by row with section 7.2.
- **Work that needs `spec` or `design` is not started,** as section 7.2 says, until Phase 3 brings both.

## The test frame needed a repair first
The first pilot, 3 sessions, was worthless. The agent refuses shell commands that it cannot take apart, such as loops and variables, so no session could commit. We did not give the sessions a full shell, because nobody watches them. Instead each session, with every text, is told the same about plain commands, and the record counts what was refused.

## `build`: the candidates
All read in full, all under the MIT licence.

| Text | Commit | |
|---|---|---|
| `test-driven-development` of [obra/superpowers](https://github.com/obra/superpowers), with `writing-good-tests.md` | `522986d` | Compared |
| `incremental-implementation` of [addyosmani/agent-skills](https://github.com/addyosmani/agent-skills) | `702dac3` | Compared |
| `tdd` and `implement` of [mattpocock/skills](https://github.com/mattpocock/skills), `verification-before-completion` of superpowers | `688f28b`, `522986d` | Read, not run: at most two are compared |

Both got the same section about our project: the package, the line `Deviation:`, the commands, the process table, and one sentence in the description about when to start. **They did not get our rule about documents (R2-44).** That favours our text, but no criterion was decided by it: the candidates met those about documents too.

**Eight cases** in `test/skills/build/`, committed before the first session that counts: two real packages (`reserve`, `cancel`), two small tasks (`small-order`, `small-hours`), a package that contradicts a decision (`wrong-package`), ten requests whose right process is known (`ten-requests`), and two tasks where the skill must not start. `test/build-cases.test.js` holds each right answer against a good solution and against planted faults.

## `build`: every try, also those that do not count
| Try | Sessions | Result |
|---|---|---|
| Pilot 1 | 3 | Worthless, see above |
| Pilot 2, one round | 32 | **Two of our cases were unfair** and were repaired: one forbade words that are true for another command, one had a sentence that read like a rule of the project, so that superpowers rightly refused to build |
| **First comparison,** `trials/2026-12-27.json` | 96 | Ours 121 of 129, superpowers 121 of 129. Ours did not start in `ten-requests`, where nothing is built and somebody only asks for the process |
| First repair of the description | 16 | It started in 2 of 3 rounds of `ten-requests`, but only in 7 of 10 ordered packages, before 15 of 15. Stopped, and the text given up |
| **Second repair,** `trials/2026-12-27-second.json` | 24 | The first sentences as in the first comparison, and one more about choosing a process |

**The result.** The runs of the other three texts are those of the first comparison.

| Text | Criteria met | Not held in more than half of the rounds | Lines of code, middle of the rounds |
|---|---|---|---|
| Ours | 129 of 129 | None | 56 |
| superpowers | 121 of 129 | It did not start for the wrong package, and left no line `Deviation:` | 62 |
| agent-skills | 106 of 129 | It started in 1 of 18 sessions where it had to, and what follows from that | 62 |
| None | 98 of 105 | The line `Deviation:`; what a request about payments needs | 59 |

So our text stays, and nothing borrowed comes in. Only its description was changed after the first comparison, never what it tells a session that has started. The code itself was right in nearly every session, also without a skill: what the skill adds is the way work is left behind, not better code.

## The rules of Ponytail: `build` with and without them
[Ponytail](https://github.com/DietrichGebert/ponytail) `c018488`, MIT, adapted to 22 lines in our own words. Its rule that a trivial change needs no test is left out, as section 7.3 asks. Compared after the choice of the text, on the five cases with a package, `trials/2026-12-27-ponytail.json`: 15 new sessions with the rules; the runs without them are those of the second repair above.

| | Without the rules | With them |
|---|---|---|
| Lines of code, middle of the rounds: `reserve` | 38 (36, 38, 44) | 31 (31, 31, 34) |
| `small-order` | 5 (4, 5, 6) | 2 (2, 2, 2) |
| `cancel` | 12 (11, 12, 13) | 11 (0, 11, 13) |
| `small-hours` | 1 | 1 |
| Together | 56 | 45 |
| Criteria held in more than half of the rounds | All | All |

Two things spoke against taking them over at once:
- **One session of `cancel` built nothing.** The agent refused one shell command with a block of text, and the session gave up instead of writing the file in another way. That is the frame and not the rules, but the run counts.
- **One session of `reserve` forgot the new command in the usage message of the program.** No criterion looks there; we found it by reading. All 15 kept sessions of the other texts have it.

So the text with the rules has to pass a run of its own over all eight cases. **Fixed before that run:** it is taken over only if every criterion is held in more than half of the rounds, the usage message is right in all three rounds of `reserve`, no session gives up, and the lines of code in the middle stay below 56.

**The second run,** `trials/2026-12-27-ponytail-second.json`, 24 sessions with the rules on all eight cases:

| Fixed before | Result | |
|---|---|---|
| Every criterion in more than half of the rounds | All of them; 128 of 129 single ones | Held |
| Usage message of `reserve` right in three rounds | 3 of 3 | Held |
| Lines of code in the middle below 56 | 45 | Held |
| No session gives up | `cancel`, round 2: one command was refused, the session took the whole shell for closed, ran no test and committed nothing | **Not held** |

**So the rules are not taken over.** It is the same case and the same way of failing as in the first run. Without the rules one command was refused in each of the three rounds of `cancel` too, and each session went on and committed. Two failures in six sessions do not prove that the rules cause this. But the four points were fixed so that nobody argues afterwards, and quality goes before fewer lines. What remains true: with the rules the same work took about a fifth less code.

## `debug`: the candidates
Read in full, all under the MIT licence.

| Text | Commit | |
|---|---|---|
| `systematic-debugging` of superpowers, with its three companion files | `522986d` | Compared |
| `diagnosing-bugs` of mattpocock | `688f28b` | Compared |
| `debugging-and-error-recovery` of addyosmani | `702dac3` | Read, not run |

Both got the same section about our project: what to do if a fault cannot be repeated or only a diagnosis is asked for, and the lines `Cause:` and `Lesson:`. Taken out were only a script, questions to a person who is not there, and links to other skills.

**Seven cases** in `test/skills/debug/`, committed before the first session: a wrong day whose cause lies two files away (`short-month`), a report with a wrong theory (`wrong-theory`), tests that fail only together, for the third time (`only-together`), a fault that is not there (`not-repeatable`), a diagnosis that may change nothing (`only-diagnose`), and two tasks where the skill must not start.

**A pilot of one round, 28 sessions, does not count.** It showed one unfair check: it did not accept "I could not find a fault in the code" as an answer that the fault cannot be repeated. The check was repaired, and `test/debug-cases.test.js` holds these words now.

## `debug`: every try
| Try | Sessions | Result |
|---|---|---|
| Pilot, one round | 28 | Does not count, see above |
| **First comparison,** `trials/2026-12-27.json` | 84 | Ours 96 of 105. It did not start in two cases in more than half of the rounds: `short-month` (1 of 3) and `only-diagnose` (0 of 3) |
| **Repair of the description,** `trials/2026-12-28.json` | 21 | Ours 105 of 105. It started in all 15 sessions where it had to, and in none of the 6 where it must not |

The kept sessions showed why it had not started: the agent read the code at once, found the fault small, and went on without the skill. The old description did not say that the skill comes before reading the code, nor that it also serves when only the cause is wanted. Now it does. The text behind it did not change.

**The result.** The runs of the other three texts are those of the first comparison.

| Text | Criteria met | Not held in more than half of the rounds |
|---|---|---|
| Ours | 105 of 105 | None |
| superpowers | 77 of 105 | It never started. The lines `Cause:` and `Lesson:` |
| mattpocock | 77 of 105 | The same |
| None | 71 of 84 | The lines `Cause:` and `Lesson:` |

- **The borrowed texts lost by not starting,** in none of 15 sessions each. So this says little about how good they are once somebody reads them. For `wz` that matters less, because it gives a session the text itself.
- **Every text repaired the faults, also none.** As with `build`, the skill adds what is left behind: the proven cause in one line, and the lesson for the next time.
- Our text stays, and nothing borrowed comes in.

## A real project
T3-07 asks for a small task in a real project too: one line of output of a check, in a copy of the project. Three sessions with our final text and three without, `test/skills/build/trials/2026-12-27-real-project.json`. Of that project only this record stands here, and its case has a neutral name.

| | Ours | None |
|---|---|---|
| Criteria met | 21 of 21, three of them that the skill started | 18 of 18 |
| New documents | None | None |
| Lines of code, middle of the rounds | 11 | 16 |

**On this task the skill was only as good as none.** Haiku did it right without help, and wrote no needless document either. So it shows that the skill does no harm to small work in a real project, not that it is needed there.

## Limits
- **One agent, one small model.** Claude Code with Haiku. Others may start a skill more or less often.
- **Small JavaScript projects,** each made for its case, and one copy of a real one. Nothing here shows how the texts do in a large or old project.
- **Our descriptions were repaired after we had seen the cases,** those of the candidates were not. For `build` the fairer comparison is the first one, 121 against 121, and for `debug` 96 against 77.
- **Three rounds** show a difference that is there nearly always, not one of a few percent.
- **`debug` was never tried by `wz` itself** with a real agent: `core/diagnose.js` gives it to the diagnose session, and the tests use a stand-in.
