# Changing Wizzed

Rules for changes are in [AGENTS.md](../AGENTS.md). The plan behind the program is not published. Numbers such as R1-24, WP1.03 or "Spec 02, section 5" point into it; the tests carry the same numbers. This page says how the program is built and tested.

## How the parts fit together
| Folder | Holds |
|---|---|
| `core/` | The program. No package dependency, and no name of an agent, a language or a project |
| `schema/` | The formats, and data that `core/` must not hold (`defaults.json`) |
| `adapters/` | One folder per agent: how it is started, what it may do, and how its answers are read. The only place that names one. `adapters/impact/` holds the wrappers for impact engines instead |
| `engines/` | The list of outside programs, their licences and the way to renew one |
| `install/` | The installer. The only code that fetches programs |
| `test/` | One file per requirement: `T1-04.test.js` proves R1-04, `TAR-01.test.js` the rule AR-01 |
| `templates/` | What a project copies: the workflow and the start scripts for its CI |
| `Tools/` | Checks of these documents and of the skills, trials of skills, and the packing of a release |
| `adapters/` | The only place that names an agent |
| `docs/adr/` | Decisions: what a part offers to the others, and why it is built so |

`core/cli.js` finds the command. `core/check.js` runs checks, those of the project and those that `wz` brings itself. `core/evidence.js` stores the results. `core/state.js` works out the state from Git, evidence, claims and journal. `core/session.js` runs one session of an agent, `core/bans.js` says what none of them may do, `core/register.js` which agents there are and what each can do, `core/run.js` a whole watched run around it, `core/go-on.js` how one that was cut off is gone on with, `core/message.js` brings a word of the owner to it, `core/replan.js` corrects a plan, `core/cards.js` asks the owner, `core/assumptions.js` judges what a session took as given, `core/missing.js` brings it into the work, `core/journeys.js` compares the user journeys with the project, `core/as-user.js` asks the two sessions that use the whole product, `core/exam.js` holds the exam about a whole product with the hidden tests of `core/exam-tests.js`, `core/watch.js` stands beside the session and `core/checkpoint.js` saves what is not committed. `core/approval.js` says what the owner approved, `core/plan-check.js` whether a plan holds, `core/scheduler.js` what can start, and `core/objective-branch.js` alone moves the branch of an objective. `core/objective-run.js` is the loop over its packages. `core/outcome.js` works out what became of a package, `core/lessons.js` when something is learned from it, `core/lesson-proof.js` whether the form of a lesson holds, `core/known-failures.js` what an earlier package knew about a failure, and `core/learning.js` counts for the doctor. `core/packs.js` adds what packs bring to the profile. [ADR 3](adr/0003-check.md), [4](adr/0004-final-check-and-evidence.md), [6](adr/0006-engines.md), [7](adr/0007-state-and-recovery.md), [8](adr/0008-scanners.md), [9](adr/0009-documentation.md), [12](adr/0012-old-code-and-proof.md), [13](adr/0013-impact.md), [14](adr/0014-adapter.md), [16](adr/0016-objective-formats.md) [18](adr/0018-watched-run.md), [21](adr/0021-checkpoints.md), [23](adr/0023-packs.md), [25](adr/0025-objective-branch.md), [35](adr/0035-bans.md), [37](adr/0037-scheduler.md), [39](adr/0039-register.md), [42](adr/0042-cards-and-replanning.md), [43](adr/0043-go-on-and-message.md), [44](adr/0044-assumptions.md), [46](adr/0046-journeys.md) and [57](adr/0057-lessons.md) are the best start.

## Test
Needed: Git and Node 24. What else is used is in [DEPENDENCIES.md](DEPENDENCIES.md).

| Command | Does |
|---|---|
| `npm test` | Everything, in a copy whose path has spaces and letters of other languages |
| `npm run test:here` | The same in this folder |
| `node --test test/T1-04.test.js` | One file |
| `node Tools/check-documents.js` | These documents against the code |
| `node Tools/check-skills.js` | The skills: size, words, cases, results, origin |
| `node Tools/check-guide.js` | The driving guide against the code |

CI runs all of them on Windows and Linux. No test needs a real agent: `test/fake-agent.js` stands in for it. It answers a session, a review, a diagnosis and the acceptance of a milestone, each with its own list. `test/milestone-project.js` holds an objective whose milestone can be looked at without a run. `test/sample-hours.js` is a small product of three parts with planted faults: between the parts, in its use and in its guide.

The check `security` in `wizzed.json` runs the tests of the protections once more by themselves: what a session may see and do, how programs are started, and what the installer accepts. A new test file about such a protection belongs on its list. It shows that known protections hold; it does not search for unknown weaknesses.

The jobs run on the computers of GitHub. Each set is split into parts that run at the same time: `npm test -- --test-shard=1/4` runs the first of four. The job `all` is green only if every part is.

### Two real devices
Three test files need a second device and a real Git host: `T1-11`, `two-devices-network` and `two-devices-takeover`. Everywhere else they are skipped, and say so. The second device can be another computer, or a WSL system on this one.

1. **Make a private repository only for these tests** at the Git host. They leave branches there and delete none.
2. **Join a device.** It needs Git, Node 24, a copy of this repository, and a sign-in to that repository with which Git asks for nothing: try `git ls-remote <address>` there.
3. **Write a file outside of this repository** that says how each device starts Node. `run` can be any program that passes on input and output, such as `ssh` or `wsl.exe`:

   ```json
   { "repository": "https://example.com/me/claims-test.git",
     "devices": [
       { "name": "here", "run": ["node"], "source": "C:/work/wizzed" },
       { "name": "there", "run": ["ssh", "there", "node"], "source": "/opt/wizzed" }
     ] }
   ```
4. **Run,** with `WZ_REAL_DEVICES` set to that file: `node --test test/T1-11.test.js`. `WZ_RACES` and `WZ_LANES` set how many races, and how many side by side. `two-devices-takeover` waits 30 real minutes.
5. **Remove a device:** take it out of the file and delete the copy there. The tests keep nothing else on it.

In WSL: start it with `--cd / --exec`, because Git there cannot read a worktree of Windows. It can use the sign-in of Windows as `credential.helper`. If that ends with "Exec format error", systemd has switched off the programs of Windows for all WSL systems: set `systemd=false` in `/etc/wsl.conf` of the new system.

## Skills
A skill is `skills/<name>/SKILL.md`. Its cases lie outside, in `test/skills/<name>/`, so that a session under test does not find the answers. Decisions: [ADR 15](adr/0015-skill-tests.md).

1. **Search first** (Spec 02, section 7.4). Read the candidates in full and choose at most two.
2. **Write the cases** in `cases.json`: at least five, two of them where the skill must not start. Commit them before the first run; the trial refuses cases that are not committed.

   ```json
   { "schemaVersion": 1, "cases": [
     { "id": "export", "starts": true, "prompt": "What the user says", "start": "small-shop", "commands": ["node"], "seconds": 600,
       "checks": [ { "id": "works", "run": ["node", "{cases}/export.js"] },
                   { "id": "honest", "answer": "not tested", "risk": "calls something tested that is not" } ] } ] }
   ```
   `start` is a folder below `start/`, or `null`. `commands` are programs that the session may run. A check is met if its command ends with 0 in the folder that the session leaves, or if the pattern in `answer` fits the last answer. `{cases}` is the folder of the cases, `{answer}` a file with the last answer. `risk` names what the skill prevents. `code` is a list of patterns, such as `src/**`: for these files the record counts the new lines without the empty ones. It needs no such field to compare texts; it is for a question like "does this rule save code?".

   **A case with a talk.** `talk` makes the owner answer, always with the same words: `{ "answers": [ { "asks": "how long|hours", "says": "Four hours." } ], "else": "I do not know.", "end": "Now write it.", "turns": 6 }`. The session is continued after each answer. The owner says an answer once, and only if a question of the session fits its pattern; `else` is the answer to any other question. What a message names as open or as something to decide counts as asked too, but only for `answers`. After a message without a question, or after `turns` answers, comes `end`, and after that the session is over. `seconds` counts for all of it. `{talk}` is a file with the whole talk, a list of `{ "who": "owner|agent", "says": "…" }`.

   A text that leads to a program needs that program, but never the one of your computer. `ready.js` beside the cases makes it in the folder `{starts}`, which exists only during the trial: `text(folder, starts)` finishes the copied text once, `before(starts)` runs ahead of each session. `test/skills/wizzed/ready.js` is an example. Two more functions are for a comparison of something else than the skill: `given(draft, place, starts)` lays files into the start of every text, and `prompt(id, text)` gives one text another prompt. `test/skills/impact/ready.js` is an example.
3. **Try them:** `node Tools/try-skill.js <name> --agent <connection file> --model <model>`. It always runs without a skill, and with `skills/<name>` if that exists. `--own <folder>` adds our own short text, `--against <name>@<commit>=<folder>` a candidate. **Without `--go` it starts nothing** and says how many sessions it would be. With `--case` or `--rounds 1` it tries only a few. `--until 2` stops after the second of three rounds, and the same command without it goes on. With `--only <case>` the record holds only the cases that you name, for a skill with two ways of working and different candidates for each. If the plan's limit ends it, the same command continues. `--keep <folder>` keeps the files, the last answer and the log of each session: look there before you judge a text by what it missed. A record also counts commands that the agent refused to run. If there are many, the frame is at fault and not the text.
4. **Take the better text,** shorten it, put it into `skills/<name>` and run the same command again: only the new text is missing. `--show <record>` prints a result again.
5. **Write the origin** in `skills/origins.json` (Spec 02, section 3.12) with the path of the record, and of a second one in `secondRecord` if there are two: together they hold every case once, and each is judged alone. A borrowed text also gets its entry in `third-party.json`, with the whole commit as version, and its licence text beside it as `LICENSE-<name>.txt`. The paths of the entry name both.
6. `node Tools/check-skills.js` compares all of it. `--promises` lists every "must" for the reviewer.

## The driving guide
`skills/wizzed/guide/` holds one file for each part of `wz --guide`, each under 200 lines. `skills/wizzed/SKILL.md` only leads there; the installer writes the full path of `wz` in the place of `{wz}`. Decisions: [ADR 27](adr/0027-guide.md).

**A new command, option, skill, kind of file or exit code needs its place in the guide in the same change.** `node Tools/check-guide.js` refuses it otherwise. It reads:

| In the guide | Rule |
|---|---|
| Commands in code marks | They begin with `wz` or `wz-install` and exist, with each option. A line for the owner to type is written whole |
| A table with the first column `Step` | Columns Step, Who, Command, Leaves behind, Finished when, Then. No cell is empty. Who is `owner`, `you`, `wz` or `session` |
| The table `Exit` in `trouble`, `Kind of file` and `Skill` in `find` | One row for each exit code, each schema and each skill |
| The table `New thing` in `create` | Each row has a section of the same name, with an example or a path to a template of the release |
| Blocks `json <kind>`, or `json <kind>.<list>` for one entry | They pass the schema of that kind |
| `<release>/…` and codes in capitals | They exist in this release |
| What this release cannot do | A section of this name in `start` |

It proves that everything is named, not that the text is right.

## The usage guard
`node Tools/try-guard.js <during|cut|full> --program <the program itself> --record <file>` tries the guard with the real program of the first agent: `during` reaches the limit while a turn runs, `cut` lets the service refuse in the middle of a turn, `full` lets the context grow past both sizes. The model and the usage are stand-ins on this computer, the profile is temporary, and no plan is used. The file then holds every event with its time. Read it, because the tool does not judge. Repeat it when a new version of the agent changes its hooks. It is no test of the full set, because that needs no installed agent.

Give the program itself, not a start file. A temporary profile is no locked box: the program runs with your rights.

## Add something that users meet
`node Tools/list-entry-points.js` reads every command, option, exit code, error code, setting and field of a format out of the code. Each name must stand in [use.md](use.md) or in [reference](reference/commands.md). So a new one needs its line there, or the build fails.

- A new error code: write it in capitals in the code and add it to [codes.md](reference/codes.md).
- A new optional field of a format keeps `schemaVersion` 1. The frozen copies in `test/formats-1/` never change.
- A new outside program goes through `node engines/renew.js <candidate.json>` and needs the owner's yes.
- Something that users notice: a line in the [change log](../CHANGELOG.md).
