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

`core/cli.js` finds the command. `core/check.js` runs checks, those of the project and those that `wz` brings itself. `core/evidence.js` stores the results. `core/state.js` works out the state from Git, evidence, claims and journal. `core/session.js` runs one session of an agent, `core/run.js` a whole watched run around it, `core/watch.js` stands beside the session and `core/checkpoint.js` saves what is not committed. `core/approval.js` says what the owner approved, `core/plan-check.js` whether a plan holds, and `core/objective-branch.js` alone moves the branch of an objective. `core/packs.js` adds what packs bring to the profile. [ADR 3](adr/0003-check.md), [4](adr/0004-final-check-and-evidence.md), [6](adr/0006-engines.md), [7](adr/0007-state-and-recovery.md), [8](adr/0008-scanners.md), [9](adr/0009-documentation.md), [12](adr/0012-old-code-and-proof.md), [13](adr/0013-impact.md), [14](adr/0014-adapter.md), [16](adr/0016-objective-formats.md) [18](adr/0018-watched-run.md), [21](adr/0021-checkpoints.md), [23](adr/0023-packs.md) and [25](adr/0025-objective-branch.md) are the best start.

## Test
Needed: Git and Node 24. What else is used is in [DEPENDENCIES.md](DEPENDENCIES.md).

| Command | Does |
|---|---|
| `npm test` | Everything, in a copy whose path has spaces and letters of other languages |
| `npm run test:here` | The same in this folder |
| `node --test test/T1-04.test.js` | One file |
| `node Tools/check-documents.js` | These documents against the code |
| `node Tools/check-skills.js` | The skills: size, words, cases, results, origin |

CI runs all of them on Windows and Linux. No test needs a real agent: `test/fake-agent.js` stands in for it.

The check `security` in `wizzed.json` runs the tests of the protections once more by themselves: what a session may see and do, how programs are started, and what the installer accepts. A new test file about such a protection belongs on its list. It shows that known protections hold; it does not search for unknown weaknesses.

The jobs run on the computers of GitHub. Each set is split into parts that run at the same time: `npm test -- --test-shard=1/4` runs the first of four. The job `all` is green only if every part is.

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
   `start` is a folder below `start/`, or `null`. `commands` are programs that the session may run. A check is met if its command ends with 0 in the folder that the session leaves, or if the pattern in `answer` fits the last answer. `{cases}` is the folder of the cases, `{answer}` a file with the last answer. `risk` names what the skill prevents.
3. **Try them:** `node Tools/try-skill.js <name> --agent <connection file> --model <model>`. It always runs without a skill, and with `skills/<name>` if that exists. `--own <folder>` adds our own short text, `--against <name>@<commit>=<folder>` a candidate. **Without `--go` it starts nothing** and says how many sessions it would be. With `--case` or `--rounds 1` it tries only a few. If the plan's limit ends it, the same command continues.
4. **Take the better text,** shorten it, put it into `skills/<name>` and run the same command again: only the new text is missing. `--show <record>` prints a result again.
5. **Write the origin** in `skills/origins.json` (Spec 02, section 3.12) with the path of the record. A borrowed text also gets its entry in `third-party.json`, with the whole commit as version, and its licence text beside it as `LICENSE-<name>.txt`. The paths of the entry name both.
6. `node Tools/check-skills.js` compares all of it. `--promises` lists every "must" for the reviewer.

## Add something that users meet
`node Tools/list-entry-points.js` reads every command, option, exit code, error code, setting and field of a format out of the code. Each name must stand in [use.md](use.md) or in [reference](reference/commands.md). So a new one needs its line there, or the build fails.

- A new error code: write it in capitals in the code and add it to [codes.md](reference/codes.md).
- A new optional field of a format keeps `schemaVersion` 1. The frozen copies in `test/formats-1/` never change.
- A new outside program goes through `node engines/renew.js <candidate.json>` and needs the owner's yes.
- Something that users notice: a line in the [change log](../CHANGELOG.md).
