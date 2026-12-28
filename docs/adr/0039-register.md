# 39. The register of agents

28 December 2026, work package WP4.13 (R4-61). It builds on [0014](0014-adapter.md) and [0035](0035-bans.md).

## Interfaces that later packages build on
| Part | Offers | Rule |
|---|---|---|
| `core/register.js` | `row(adapter)` and `read(adapters)`: what an agent is and can do, asked for now · `tried(adapter, trial)`: exit code 4 without a passed trial · `trialOf(adapter)` | The only register. It stores nothing and chooses no agent |
| `adapter.json` | `trial { version, at }`, `signInReader` | An adapter without `trial` is "written, not supported" |
| Adapter: `signIn(text)` | `{ signedIn, endsAt }` | Nothing else of the answer leaves the adapter |
| `core/session.js` | `trial: true` starts a session of an agent without a trial | Only for the conformance kit (WP4.06). No command sets it |
| `wz doctor --agents` | The register, as text and with `--json` | Changes nothing |

## Decisions
- **`unknown` is a value of its own.** A list of the abilities stands in the register; one that a manifest does not name is `unknown` there. An agent that is not installed is `unknown` in all that only it could tell.
- **Who is signed in is never read into a variable that goes on.** The real program answers with e-mail, organisation and plan. The adapter takes two values out of it. A reason is always in our own words, and a report on usage that has a wrong form is named by the place of the fault, not by its value.
- **The trial belongs to the adapter and comes with the release.** Until the conformance kit exists, that of Claude Code is the one of 25 December 2026 ([0014](0014-adapter.md)). A newer version of the agent does not take the trial away: programs of this kind renew themselves every few days. `versionState` says `newer`.
- **`core/session.js` refuses, because every session goes through it.** `wz run` and `wz review` ask earlier too. An agent of another maker is not taken for a review before its trial.
- **Plain `wz doctor` asks neither for the sign-in nor for the limits,** because that takes up to half a minute. It takes version and abilities from the same place.
- **A signed-out agent is not asked for its limits.** They are `unknown`, and only the sign-in is a warning.
- **One agent after the other.** What holds the programs of one question would also end those of another.

## Tried with the real program
Claude Code 2.1.356 on Windows, 28 December 2026: version, sign-in with its end, trial, abilities, models and both limits were right. No session was started.

## The second agent, for WP4.06
OpenCode has no adapter yet, so it is not in the register. Known so far, and not tried in a session: `opencode auth list` ends with a number of credentials, `opencode run --format json --title <title> --dir <folder>` takes the task over standard input, and it does not tell its limits.

## Limits
- **"Signed in" is what the program says.** Whether the service still accepts it shows only the reading of the limits or a session.
- **The trial says that the adapter worked once with that version,** not that each ability is true. R4-18 proves that.
- **The trials of skills** (`Tools/skills/trial.js`) start their agent through `adapters/skill-trials/`, without the register. That is a tool for the makers of Wizzed.
- **`goOn`, `message` and `list`** have values since WP4.14 ([0043](0043-go-on-and-message.md)).
