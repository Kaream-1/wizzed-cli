# 14. The adapter for Claude Code, and one session of an agent

25 December 2026, work package WP2.01 (R4-07, R4-14, R4-19, AR-01, AR-09, AR-11). The specification stays the source.

## Interfaces that later packages build on
| Part | Offers | Rule |
|---|---|---|
| `adapters/<id>/adapter.json` | The manifest: versions, command words, models, capabilities | The only place, with `index.js` beside it, that knows an agent |
| `adapters/<id>/index.js` | `session`, `result`, `usageQuery`, `usage` | It only translates. It starts nothing and decides nothing |
| `core/adapters.js` | `list`, `get`, `versionOf` | `adapters/index.js` lists the agents. A new one gets its line there; other folders in `adapters/` do not count |
| `core/models.js` | `choose(step, class)` | The table is data in `schema/defaults.json`. Only the device settings change it |
| `core/clean-env.js` | `clean(env, { keep, set })` → `{ env, removed }` | The only way to an environment for an agent. `removed` holds names, never values |
| `core/usage.js` | `read`, `required` | `read` never throws because of the agent; `required` ends with 4 |
| `core/session.js` | `run({ step, kind, task, cwd, rights, refuse, seconds, signal, where })` | One session, one result, two journal entries `session-start`. For the supervisor (WP2.02) |

There is no command yet. `wz run` comes with the supervisor.

## Decisions
- **The settings of the user and of the project are not loaded.** Their hooks, memory, instructions and permissions would steer the session. What the user forbids (`permissions.deny`) is passed on all the same. If that file cannot be read, nothing starts, because a refusal could be missing.
- **A list of what passes, not of what is removed.** So a credential with an unusual name stays out too. An address with a password in it stays out even under a known name.
- **The sign-in comes only from the program's own store.** A key or token in the environment is removed: it would also change who pays.
- **Two rights:** "read" has no tool that writes and no shell. "edit" has both. Nobody is asked while it runs; what is not allowed is refused and counted.
- **The result is compared with what was asked.** Another session number, more tools than given, no result or another exit code than 0 is never `finished`. `finished` says only that the session came to its end, not that the work is good.
- **The usage comes from the maker of the agent** (AR-09). `wz` asks the program, which asks its maker. It costs no tokens. `wz` adds up nothing of its own.
- **Every start is held:** also the question about usage. Installed over a package manager, the program is a script that starts another one; ending only the first would have left `wz` waiting for the second.
- **`strongest` is `opus`.** The larger model Fable was refused with "requires usage credits". That would be spending. With the owner's yes, the device settings can name it.
- No web tools, no background tasks, no memory of its own.

## Measured with the real program
Claude Code 2.1.356 on Windows, 25 December 2026, four small sessions. Three other builders worked at the same time.

| Tried | Result |
|---|---|
| Asking for the usage | 0 tokens, 18 to 28 s, on a busy computer |
| The guard and `wz` at the same time (AR-09) | 55 % and 27 %; five seconds later `wz` read 56 % and 27 %, with the same reset times |
| A right to edit, and a planted variable | File written; variable empty in the session, value not in the output; 68 names removed |
| `git push` and a file outside the folder | Both refused |
| A subagent | One session, one result |
| A right to read | No tool that writes; no file came into being |
| The last small session, after all repairs | `finished` after 12 s; the usage was read before and after |

All other cases run against a stand-in (`test/fake-agent.js`), because real sessions use the plan and need an account.

## Limits
- **The right to edit confines only the file tools.** A command in the shell can write outside the folder. Until the isolation of Phase 5, a person watches.
- **Files with credentials on the device stay readable,** and the profile of a shell can set variables again.
- **A rule of the user with a path relative to the settings file** may mean something else in the session.
- **The report on usage is called experimental by its maker.** If its form changes, the reading is `unavailable` and nothing starts. `wz doctor` names the version and says if it is newer than the tested one.
- **The usage costs time:** two questions for each session.
- **Money is not told** (`usd` is `null`): the program only estimates it, and a plan is not billed that way.
- **Linux and macOS:** the tests with the stand-in run on Windows and Linux. The real program was tried only on Windows.
- **Only version 2.1.356 was tried.** The oldest accepted version, 2.1.273, was not.
- One session at a time in one `wz`: when it ends, everything that this `wz` started is ended.
- **Contract version 2** came with WP4.14: going on, a message of the owner, and the list of sessions ([0042](0042-go-on-and-message.md)).
