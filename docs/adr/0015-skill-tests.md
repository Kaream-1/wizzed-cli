# 15. The test frame for skills

25 December 2026, work package WP2.03 (R3-01 to R3-05, R3-55, R3-56). The specification, sections 3.12, 7.3 and 7.4, stays the source. How it is used: [Skills](../develop.md#skills).

## Interfaces that later packages build on
| Part | Offers | Rule |
|---|---|---|
| `Tools/check-skills.js`, `Tools/skills/look.js` | `look(root)` → `{ faults, notes, promises, counts }` | Starts no agent. Runs in CI. All seven requirements |
| `Tools/try-skill.js`, `Tools/skills/trial.js` | `prepare` counts the sessions, `perform` runs them | The only place that starts sessions for a trial. Not in CI |
| `Tools/skills/judge.js` | `judge(trial, cases)` | The only place that says better, equal or worse |
| `Tools/skills/*.schema.json` | The formats of `origins.json`, `cases.json` and a record | They belong to this repository, not to users of `wz`, so they are not in `schema/` |
| `adapters/skill-trials/claude.js` | `name`, `version`, `place`, `words`, `environment`, `read` | The whole connection to an agent. The adapter of WP2.01 may replace it. `test/trial-agent.js` is the stand-in with the same parts |

## Decisions where the specification is silent
- **The cases lie in `test/skills/<name>/`,** not beside the skill: a session could read the answers, and every installation would carry them.
- **A record holds only runs,** never a result. The check works the result out again and refuses an `origins.json` that says something else.
- **A criterion is held** if it was met in more than half of the rounds. Better means more criteria held. Between a skill and no skill, "started" does not count, because without a skill nothing can start.
- **No other text in the record may be better than the skill in use,** whoever wrote it. So a borrowed text that was shortened too much is found as well.
- **"Prevents a named risk"** (R3-05) needs a criterion with `risk` that was met in every round, and a result that is not worse than without. A sentence alone keeps no skill.
- **A record is outdated** when the cases change: that is a fault. When only the skill changes, a note says so, because each new trial costs sessions. The owner decides whether that is enough (Spec 02, section 13).
- **The texts take turns,** round by round, and all rounds of a case start from a copy of the same commit.
- **A session that fails gives no run.** One whose time is up does: that is a result.
- **A "must"** needs a command that `wz` really has, or `check:<id>`, in the same sentence.
- **Only MIT, BSD and Apache-2.0** come into skills (AR-10), and the licence text beside a borrowed text is compared word for word, with the reader of WP1.09.
- **`skills/` and `third-party.json` do not exist yet.** The first skill brings them (WP2.04). The block for `AGENTS.md` will be `templates/agents-block.md` (WP2.16) and is counted from then on.

## Own frame, not `claude plugin eval`
Claude Code 2.1.356 has a command of its own that runs cases with and without a plugin. We read its help and **did not try it**. It tests plugins of one agent, while R3-04 asks for every supported agent, and its help names no way to set one text against another. Its graders can be models; ours are commands. If our frame proves wrong in WP2.04, both get the same cases.

## First trial with a real agent
Claude Code 2.1.356, Haiku, a small sample skill, one round, 25 December 2026:

| | Without | With the skill |
|---|---|---|
| A case where it must start | Not started, 1 of 2 criteria | Started, 2 of 2 |
| A case where it must not | 1 of 1 | Not started, 1 of 1 |
| Time, both sessions | 34 s | 52 s |

**It showed one fault that would have changed every result:** `--setting-sources project` does not keep out the instructions in the user's own profile, although the documentation reads so. The connection now excludes them by name (`claudeMdExcludes`), and a second session showed that they are gone.

## Limits
- This trial proves the connection, not a skill. Three rounds of five cases have only been run with ready-made records and the stand-in.
- The mail address of the account and the agent's built-in skills are still seen by each session. They are the same for all texts, and no record holds an answer.
- Files of a session are kept out of the project by its folder and its permissions, not by an isolated machine. Only cases of our own are run.
- A record is made with one agent. From Phase 4 on two must pass (R3-04); `origins.json` then needs a second record.
- No command sees that a borrowed text is called our own, or that a promise is made without the word "must".
- Three rounds show large differences only.
