# 27. The start skill and the driving guide

27 December 2026, work package WP2.16 (R3-57, R3-58, R3-59). The specification, section 7.5, stays the source.

## Interfaces that later packages build on
| Part | Offers | Rule |
|---|---|---|
| `core/guide.js` | `guideCommand`, `PARTS`, `words()`: how this `wz` is started | A new part of the guide is one entry in `PARTS` and one file |
| `core/start-skill.js` | `place(release)` for the installer, `look(release)` for the doctor | The only place that writes into the folder of an agent |
| `startSkillFolder(env)` of an adapter | The folder for skills of all projects, if a setting of the device moved it. Optional; otherwise `startSkillPath` of the manifest counts | An agent whose folder does not exist is not on this device and gets nothing |
| `templates/agents-block.md` | The text for the `AGENTS.md` of a joined project | It counts for the 2,000 tokens of R3-02. `wz profile --join` will write it (Phase 3) |
| `Tools/check-guide.js` | Compares the guide with the release | How the guide is written for it stands in [develop](../develop.md#the-driving-guide) |

## Decisions where the specification is silent
### The start skill
- **A mark with a checksum says what is ours.** It stands at the end of the file. A file without it, with another text above it, or behind a link is foreign: it stays, and the installer warns. So a hand-made change is never lost, and we need no list of what was placed.
- **It is placed after the release is active,** and a failure there is only a warning. Wizzed works without it.
- **Going back also changes the skill.** A release that has none takes back the one that we placed, and nothing else.
- **The doctor looks only if Wizzed is installed.** A source folder has nothing to miss.

### The guide
- **It is printed by a command,** not placed beside the skill. So it always belongs to the release that runs, and an agent without skills can read it too.
- **`wz` stands for a long path.** The head of each part says which. The examples stay short, and no path is written into the release.
- **A session that `wz` started is refused.** `wz` keeps a folder for each session under its name, so it recognises them without a new variable. This is help against a mistake and no lock.
- **The person says yes in words, the agent types it only for files.** `approved: true` in a package may be typed after a clear yes to exactly this text. The decision about a result is only typed by the owner, at a terminal (R2-20).

### The comparison
- **Facts come from the code:** commands and options from the program, exit codes from `core/envelope.js`, kinds of file from `schema/`, skills from their folders. Nobody keeps a list.
- **Codes of errors need no place in the guide.** Their hints say what to do, and the reference has them all. A code that the guide names must exist.
- **What only the start skill names has no place in the guide yet.** So the two cannot cover for each other.

## Measured
Claude Code 2.1.356, without a sign-in and so without a model, by the list of skills that a session reports at its start:

| Start | Sees a skill in the folder for all projects |
|---|---|
| Usual, in any folder | yes |
| With `CLAUDE_CONFIG_DIR` | yes, only the one in `skills` below that folder |
| As `wz` starts its sessions (`--setting-sources ""`) | no |

So a session of `wz` does not even see the start skill. The refusal of the command is the second barrier.

## How the start skill is tried
- **A copy of the release for each session.** The skill leads to `wz`, and `wz` writes into the user profile. `test/skills/wizzed/ready.js` makes a copy of the release and a user folder beside the trial, and the copy notes each call. So a session reads the real guide, the check sees whether it did, and nothing of the computer changes.
- **The copy has no engines.** Otherwise the doctor would miss them in each session, and all of them would talk about the installation.
- **Ten cases,** two of them where the skill must not start: ordinary work in a project that has not joined, and a general question. The others: an empty folder, a project that joins, drafts for work and for a goal, the state, a question, a wish to loosen a rule, a repair.
- **The right answers are tried first without an agent** (`test/T3-59-cases.test.js`): what the guide leads to meets every check, and planted faults do not.
- **A first round of 20 sessions came before the counted ones,** on 27 December 2026, to find faults of the frame and of the texts. It found four, and nothing of it counts as a result:
  - A repair in a joined project: the wish did not name Wizzed, the session saw `wizzed.json` in a list of files and went on without the skill. The description now says that nobody will tell it, and to look before a file is changed.
  - An empty folder: the guide was read, and then the program was built at once. The skill and the guide now begin with "First agree, then build".
  - A project that joins: the drafts lay in a folder of their own, where `wz` does not see them. The guide now names the real place, and how a draft is checked before it is on the target branch.
  - Drafts for work: the case was wrong. It asked for a fact that another file of the start already said, and the session rightly did not write it twice. That file no longer says it. The joining project may now also record its copied component, because the guide asks for that.
- **The counted run was stopped once,** after two of its three rounds: in the repair both sessions waited for the yes, but wrote the package only into their answer. The guide now says that a draft is a file. A changed text begins again, so all three rounds of the skill were run anew.
- **Three groups of cases ran side by side,** each with its own record. The records were joined afterwards; all but the runs is the same in them. In the first comparison, 20 of the 30 sessions without the skill ran before a limit of the plan was reached, and everything else after it.
- **Not tried in sessions:** device settings, because a session could write into the real user profile, and a product plan, because the owner fills it together with the agent. Their examples and commands have tests of their own.

## Results
Ten cases, three rounds, Claude Code 2.1.356 with Haiku, 27 December 2026.

| Text | Criteria met | Not held in more than half of the rounds |
|---|---|---|
| No skill, 30 sessions | 42 of 108 | 22 criteria, among them: the guide is read, the drafts are valid, nothing is built before the yes |
| The skill, first comparison, 30 sessions (`trials/2026-12-27.json`) | 131 of 138 | The state of the project was not asked for (`state/state`) |
| The skill after one repair, 30 new sessions (`trials/2026-12-27-second.json`) | 138 of 138 | None |

A session with the skill has one criterion more in each case, that it starts or does not start; so the totals differ. The first comparison took 35 minutes of session time and about 925,000 new tokens, the second run of the skill 22 minutes and about 626,000.

**The repair.** All seven missed criteria of the first comparison, in five sessions, had one cause. The guide told the session to put its name (`WZ_SESSION`, `WZ_AGENT`) before every command. A command with something before it does not fit a permission for the command itself; it was refused, and the session took the whole shell for refused. The guide now says that a command that only looks needs no name, and that every command that does more still needs it: without a name `wz` takes the caller for a person.

**The skill stays, and it is our own text.** It started in all 24 sessions where it should, and in none of the 6 where it should not.

**Two texts of others were read in full and not run:** `using-superpowers` of [obra/superpowers](https://github.com/obra/superpowers) `522986d` and `using-agent-skills` of [addyosmani/agent-skills](https://github.com/addyosmani/agent-skills) `702dac3`. Each leads into its own collection and never names Wizzed, so it could not meet a case. We have not measured whether their wording would start a skill better.

## What this does not prove
- **The text was repaired after we had seen these cases.** 138 of 138 shows that the known faults are gone, not that there are no others.
- **The sessions without the skill were not run again** for the second comparison. They ran up to about two and a half hours before it.
- **One agent and one small model.** The numbers say nothing about how a stronger model or another agent does.
- **A name before a command that does more can still be refused** by the permissions of an agent. No case claims a package, so no session has shown it.
- **No case goes to the end.** The sessions stop at drafts, answers and proposals; none claims, builds, reviews or merges.
