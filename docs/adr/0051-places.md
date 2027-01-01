# 51. Errors while writing, and the places of a name

29 December 2026, work package WP2.19 (R4-66). The specification stays the source, sections 3.14 and 7.3. It stands beside [0013](0013-impact.md) and builds on [0006](0006-engines.md) and [0032](0032-early-warning.md).

**Dropped on 1 January 2027.** The comparison with real sessions showed no gain (see "Result"), and the owner, asked whether to drop this help and keep only the record of the trial, said: "Yes, drop it". **Nothing of it is in Wizzed:** no command, no option, no engine. The program and the cases of the trial stay, never merged, in [pull request 48](https://github.com/Kaream-1/wizzed-cli/pull/48) of the public repository, commit `bd954ec`. All paths below mean that commit, except the record of the sessions, which is kept here. The rest of this page is written as it was during the trial. The yes of 29 December 2026 to the engine TypeScript 7.1.2 has no more use.

**When to look at it again:** a large project, or one with a slow type check, where agents miss places. That was not measured.

## The parts that were tried
| Part | Offers | Rule |
|---|---|---|
| `core/places.js` | `errorsIn(at, files, …)`, `errorsOf`, `whereOf`, `reads(file)` | The only place that asks for errors and lines. It names no engine and no language |
| `adapters/places/<engine>.js` | `reads(file)`, `errors({ ask, files })`, `where({ ask, files, name, file })` | Translates one engine and says what it does not see. `index.js` there lists the wrappers by the name of the engine in `engines.json` |
| `engines/ask-server.js` | One question in a file, one JSON as answer | Starts a language server, asks it and ends it. It knows no language |
| `core/early-warning.js` | `changed(files)` | The errors in files after an edit, or null |

## The short trial
Before anything was built, 29 December 2026, on one Windows computer under full load, so the times are upper ends. Two open projects with few libraries: hono (about 200 files) and the source of typeorm. The marks were fixed before the first measurement.

| Until a planted error in one changed file is named, in seconds | hono | typeorm |
|---|---|---|
| Language server of TypeScript 7.1.2, started for the question | 2.4, 3.3, 5.1 | 11.1, 12.6, 13.5 |
| The same, already open | 0.05 to 0.3 | 0.1 to 1.8 |
| Type check with 7.1.2, full | 5.2, 6.1, 8.5 | 7.3, 13.9, 15.0 |
| Type check with 7.1.2, incremental | 4.5, 5.4, 7.3 | 18.6, 19.1, 22.4 |
| Type check with 6.0.3, which both projects use, full | 22.5, 27.7 | 28.2 |
| The same, incremental | 22.9, 23.8 | 37.2 |

- **Memory:** 113 to 191 MB.
- **More than the type check, a little.** Of 13 planted cases the server named two more: a wrong type in a file that no setting of the project covers, and broken syntax in a JavaScript file.
- **Less than the type check.** A changed signature broke four places in other files. The type check named all four. The server was asked about the changed file and named none.
- **Places.** Six of six planted users and none wrong; a text search found five of six and three wrong lines. For real names, lines of the server against lines with the word: 3 and 13, 4 and 17, 4 and 107, 195 and 256.
- **No false alarm** in 280 unchanged files.
- **The older way,** `typescript-language-server` 6.1.0 with TypeScript 5.9 and 6, found the same users and gave its first answer after 15 seconds instead of 6.

This is a gain by the marks: sooner than the check of projects with TypeScript 6, and exact places. **Against a project that already uses TypeScript 7 a server that is started for each question is hardly sooner.**

## The comparison that decides
Prepared on 31 December 2026, before any session. It lies in `test/skills/places/`.

- **Six packages in one TypeScript project, two sides, three rounds: 36 sessions.** Both sides have the skill `build` and the type check of the project. Only one side has the two sentences about `--where` and `--errors`, and the program behind them.
- **The packages differ in what the type check can name:** a changed signature, an amount with another form, a number with another unit behind a re-export, a value that can be missing, a function that a string leads to, and a small change where nothing helps. A name such as `format` or `total` means several things in this project.
- **The right answers look at the behaviour,** with other orders than those that a session sees. Places that the type check does not name have an answer of their own. Good solutions meet all of them, and planted faults miss exactly theirs.
- **The rule for the result** stands in `report.js`: no answer is worse, and the type check fails at least a fifth less often (and at least 3 times less), or the usage is at least a tenth less.
- **Limit:** the project is small and its type check is TypeScript 7, which answers in about 2 seconds. So `--errors` can hardly win time here. The comparison mostly shows whether exact places help.

    node test/real-engines.js <folder>
    WZ_TEST_ENGINES=<folder> node Tools/try-skill.js places --agent adapters/skill-trials/claude.js --model <model> --own test/skills/places/texts/with --keep <folder for the sessions> --go
    node test/skills/places/report.js <record> <folder for the sessions>

### Result
31 December 2026 and 1 January 2027, 36 sessions with one model. The record is `test/skills/places/trials/2026-12-31.json`. **No gain by the rule.**

| 18 sessions on each side | Without | With | Needed for a gain |
|---|---|---|---|
| Answers missed | 0 | 0 | None worse |
| Type check failed | 6 of 43 | 6 of 42 | At least 3 fewer, and a fifth |
| Usage, weighed, the middle sessions of all packages | 509992 | 492957, 3.3 % less | 10 % less |
| Time of the middle sessions | 921 s | 744 s | Does not count |

- **The help was seldom used:** 7 of the 18 sessions that had it asked at least once, 11 never did.
- **The packages were not hard enough to show a difference in quality.** Both sides met every answer. So the comparison says that the help saves little in a small project with a fast type check. It does not say what it does in a large one, or beside a slow type check.
- **The time proves nothing:** the internet line was bad during some sessions of the first day, and that hit one side more.
- **39 sessions were started for these 36.** Two of the package `low` ran out of time because the line lost 20 to 30 % of its packets; they gave no usage and were repeated, one on each side. One of the package `currency` was cut off by the limit of the plan and ran again. The owner agreed to 39 starts in all. No run was left out because of its result.

## Decisions
- **The server is closed after each question.** An open one answers at once, but needs a helper that stays, that knows when a file changed, and that ends with the session. The start time does not ask for that yet. If the comparison shows that waiting is the loss, this is the first thing to change.
- **It is never evidence.** Nothing is stored, no check changes, and the text of each answer says so.
- **No answer is `not_run` with a reason, exit 4 and a line in the journal.** Reasons are those of [0013](0013-impact.md). Half an answer counts as none.
- **What the answer does not see is part of the answer:** `notSeen`.
- **Severity 1 and 2 count as errors.** The server gives an unused name severity 2, also where the project makes it an error. Hints are left out.
- **Users are asked for in two ways.** The list of the server leaves out uses through `require` in plain JavaScript, without a word. But each of them knows its definition. So every other place of the word is asked where it leads.
- **The outermost definition of a name counts first.** A variable inside a function often has the same name by chance. It is told as a warning. Two at the same depth are a question back, with the way to ask again.
- **After an edit the session does not wait.** In a project of 270 files on a busy computer the answer took 9 to 18 seconds. So the entry for the agent runs it beside the session. One question at a time is asked in a project, and an answer about a file that has changed since is dropped.

## Found
- **The server fetches type packages by itself** from the internet, into the folder of the user. It gets the setting `disableAutomaticTypeAcquisition`, an empty search path for programs, and a home folder of its own like every engine. Each of the first two alone stops it.
- **Under another name of the project folder every user was lost without a word.** Windows has short names such as `NAME~1`, and there are links. The server answers with the true path, which then looked like one outside of the project, and the answer was "nobody uses it". The planted cases found it. The starter now stands in the true path of the folder.
- **A setting of a project can name program code for the editor.** This server does not run it. The planted cases look for that with each new version.

## Limits
- TypeScript and JavaScript only.
- Errors that a change causes in other files are not named.
- Not found: a use through a string, in a template, in another language, or under another name that `require` gave it.
- A wrong name in JavaScript is only named if the project has it checked.
- Without the libraries of the project, their imports count as errors.
- An edit by a command in the shell brings no warning, as in [0032](0032-early-warning.md).
- An agent that ends with its last answer, as in a run without a person, may end before the warning is there. A session of `wz` gets none anyway.
