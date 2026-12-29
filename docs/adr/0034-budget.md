# 34. The budget

28 December 2026, work package WP5.01 (R4-08, R4-09, E5-04). The specification stays the source, sections 4 and 6. It builds on [0014](0014-adapter.md) and [0018](0018-watched-run.md).

## Interfaces that later packages build on
| Part | Offers | Rule |
|---|---|---|
| `core/session.js` | Every session has a reserve, a watch and a correction. `unattended: true`, for one that starts by itself, needs a budget and is bound by it. The result holds `budget: { reserved, used }` and `overBudget: { reason, limits }` or null | The only place that starts a session, so none gets around the budget |
| `core/budget.js` | `look(adapter, reading, about)` → the limits as text, or an error · `reserve` · `settle` · `watch` · `LIMITS` | `look` writes nothing |
| `core/focus.js` | `required` and `word`: whether a project starts by itself, and whether the owner's word holds for it · `lines()` for places that show the limits · the command `wz profile --budget` | `coreFocus` and `untilConsumed` in the device settings are written only here, after a person said yes |
| Error `NOT_IN_FOCUS`, exit code 3 | An unattended session of another project, or without a name in `where.project` | For the turns between projects (WP5.04) |
| Error `BUDGET_USED`, exit code 6 | `data.budget`: the limits that were in the way, each with `part`, `used`, `reserved`, `limit`, `resetsAt`. The one that holds longest comes first | For waking up after a limit (WP5.13) |
| `core/usage.js` | `read(adapter, { beside: signal })` | The question while a session runs |
| `state/budget/<agent>.json` | The last reading, the share that was used in each week, open reserves, the last sessions | Only `core/budget.js` reads it |
| Journal | `budget` in the result of `session-start` | What was reserved and used, in percent of the two windows |

## Decisions
- **The share is measured, not counted.** It is how far the weekly number of the maker rose while a session of `wz` ran. So `wz` adds up no tokens (AR-09), and what others use meanwhile counts too (R4-09). Between two sessions their use counts against the windows only: otherwise the owner's own work would use up the share.
- **Two sessions side by side are not counted twice.** There is one ledger for each agent on a device, and only the step from the last reading to the next one is added.
- **What is reserved comes from experience:** the highest of the last ten sessions with the same step and model, with an upper end. Without that end, one session beside a lot of other work would stop all that follow, and then no new experience could correct it.
- **What is not known counts as used.** Without a reading at the end the whole reserve stays used. If `wz` was ended by force, at most the reserve counts for the time that nobody saw.
- **The budget binds only what starts by itself.** The owner, 28 December 2026: up to 80 % of the weekly limit, and "the sessions in those 20% must be started manually by me". So a session that a person starts keeps only the limits of the windows. Before, the budget held for watched runs too. `wz run` needs a person at a terminal, so its runs are always of that kind. An unattended session without a budget is refused.
- **What a person starts still counts for the share.** The maker's number does not tell the two apart, and counting too much is the safe side.
- **`ownerSharePercent` lowers the weekly limit for everything that starts by itself.** With 20, none of it starts above 80 %, whoever used it. That is the only reading under which the part really stays free.
- **One project starts by itself, the core focus** (R4-69, WP5.21, 29 December 2026). It counts at the start only: a session that runs is not ended because the owner names another project. Its limits go on being kept.
- **The word "until the limit is consumed"** (R4-70) lifts the share and the owner's part, never the 90 % and 95 %. It is tied to the reset that the maker names, not only to the clock, and to one agent, because each agent has a week of its own. So a new week, or the plan of another account, ends it without anybody doing something.
- **Both are set by a command and not by hand in the file.** The command knows the reset, refuses a name that was typed wrong, and needs a person at a terminal. No session may write the device settings any more; that ban has the same limit as every ban ([0035](0035-bans.md)).
- **At a limit a session is ended like by `Ctrl+C`:** a checkpoint first. That is a stop and no failure of the package.
- **One failed reading ends nothing, 15 minutes without one do.** The maker's service can be away for a moment.
- **While a session runs, the question goes without the controller of the session.** On Windows that one ends everything this `wz` started, the session included.
- **A window is known by its reset, within ten minutes.** Another reset before the old one has passed means another account; each keeps its own count.
- **Only the fields that do something are accepted.** `undecidedTotal` and `sessions` come with the packages that use them (WP5.04, WP5.14).

## Measured
With the real program on Windows, 28 December 2026: the question beside a session gave the same two numbers as the one with a controller, 21 seconds against 13, and used no tokens. Interrupted, it ended at once. No real session was run with a budget; the tests use the stand-in.

## Limits
- **The first reserves** (10 % of the 5-hour window, 2 % of the week) and their upper ends (30 % and 6 %) are proposals. No real session was measured for them.
- **A session can end above a limit** by what is used within five minutes.
- **Limits for a single model are shown, not kept.** At such a limit the agent itself stops.
- **A plan that does not name both windows** starts no session. Agents without windows come with WP5.12.
- **The budget of a mandate** is looked at before each package, not while a session runs ([0037](0037-scheduler.md)).
- **Each device has its own focus and its own word.** They stand in its settings and are not shared.
- **Each device keeps its own count of the share.** The limits of the windows and the part of the owner hold over all devices, because the maker's number does.
