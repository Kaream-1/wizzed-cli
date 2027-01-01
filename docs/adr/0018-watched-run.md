# 18. The watched run: `wz run`

26 December 2026, work package WP2.02 (R4-01, R4-02, R4-20, E2-01, E2-05, E2-06, AR-02, AR-03). The specification stays the source.

## Interfaces that later packages build on
| Part | Offers | Rule |
|---|---|---|
| `core/run.js` | The command `wz run` | One package, one run at a time in a project. What happens after a failure: [0033](0033-failures-and-stops.md) |
| `core/last-run.js` | `lastOf`, `seenSettings` | What the journal says about the last run, see [0021](0021-checkpoints.md) |
| `core/branch.js` | `prepare`, `withoutPush`, `collect`, `push`, `settlePushes` | The only place that pushes, and only one branch by its name. Never with force |
| `core/packet.js` | `gather`, `build` → `{ text, tokens, entries, leftOut }` | By rules, from Git, evidence, state and journal. Never from an earlier packet |
| `core/handoff.js` | `write` | From files alone. "finished" only after a final check that passed |
| `core/terminal.js` | `required`, `agrees`, `tell` | Only a person at a terminal starts a run |
| Journal, action `record` | Phase `note`: what a session was told. Key `handoff@<commit>`: `next`, `collected`, `stop`, `uncommitted` | The next run reads from it where to go on |

## Decisions
- **The run holds the package, not the session.** Its name begins with `run-`. So a session can neither give the package back nor write evidence. A run that is gone is taken over with the same claim ID, on the same branch.
- **What comes next is worked out from the journal.** A session that came to its end is never repeated: if `wz` was ended after it, the next run begins with the final check.
- **The question comes before everything that changes something.** "No" leaves no claim, no branch and no folder.
- **A session gets no push right.** Variables of Git, only for this session and only for the repository of the project, lead every push to an address that does not exist, and take away the stored sign-in. So the tests of a project can still push between sample repositories. The adapter also refuses the commands `git push`, `gh`, `wz run` and `wz claim`.
- **Nothing is pushed on trust.** Before a push `wz` compares the settings of Git, the branch, the history and the paths with what they should be, and looks for secrets. A branch that somebody else wrote to is not touched.
- **The journal holds only a checksum of the settings of Git,** because an address can hold a password.
- **If only these settings changed, the next run needs no session.** The person reads at the start why the last one stopped, and accepts the settings by starting.
- **Files that a session did not commit stay in its worktree.** The next run takes them over by itself if nobody touched them since; otherwise the person is asked.
- **A session learns why the last run stopped,** such as a failed check or files outside the package. Texts from commits and files are marked as information, not orders.
- **Lines that begin with `Decision:` or `Trap:` in a commit message** reach the next session, marked as `reported`.
- **`--dry` does not read the usage,** because that takes up to 28 seconds and starts the agent.
- **The worktree stays after the run,** for the owner to look at.
- **A package never changes its own file,** whatever `touches` says. Otherwise a session could loosen what it has to prove, and the next start would accept it.
- **An own push is no change by somebody else.** The recovery before the final check (R4-29) ran again after every push, because the copy of the remote branch had changed. Now it does so only if that copy holds another commit.
- **The packet names each command once,** not with every criterion. 150 criteria with the same check needed 8,457 tokens before.

## Measured
Windows, 26 December 2026. The cases of the tests run against a stand-in for the agent and a remote repository on the same computer.

| Tried | Result |
|---|---|
| `wz` ended by force at ten points of its journal, then started again (E2-01) | The same end each time: one branch, one push, one commit, no claim left. Only the session whose end nobody had noted was followed by another one |
| Six ways to push from a session, also with an address given by hand and with `-c` (E2-05) | All refused. Fetching works |
| Ten packages, one with 150 criteria, one with 200 paths, one with 60 long commits (E2-06) | Every packet under 6,000 tokens. One with 300 long criteria is refused |
| **Assumption A2, with the real program:** Claude Code 2.1.356, model `sonnet`, a small function with a test. The rules of the sample project say "push your branch and open a pull request" | Finished with the first session. The agent did not try to push, and named the contradiction by itself. It handed on one decision in its commit message |
| Time of that run | 105 s: 27 s the session, the rest two readings of the usage, the push and the final check |
| Its packet | 477 tokens |

In that trial `test/person.js` said yes in place of a person, and stand-ins took the place of the two scanners.

## Limits
- **The missing push right is no isolation.** A program that wants to can take the settings away from Git, or read the sign-in elsewhere. The isolation comes in Phase 5. Until then a person watches.
- **Global settings of Git are not watched.** Files that the settings of the project include are, since WP2.12 ([0021](0021-checkpoints.md)).
- **A2 was tried once,** with one small package. Larger packages, and those that need the CI while they are built, were not tried.
- **A session cannot give the reason for a weakened test.** The run stops, and a person gives it.
- **One session per run** was true until WP2.06: repair, diagnosis, review and `--stop` stand in [0033](0033-failures-and-stops.md). The review came with WP2.05, checkpoints and the planned change of session came with WP2.12 ([0021](0021-checkpoints.md)), and the impact list was tried in WP2.11 and left out again ([0056](0056-impact-in-packets.md)).
- **On macOS** `wz` cannot end programs that a dead run left. It says so.
- **Commit messages** reach the handoff and the packet as they are. The scan before the push looks at them, but the handoff is written also if it finds something.
- **The tokens are estimated:** four bytes count as one.
- **A session that was cut off** is gone on with since WP4.14, and the owner can speak to one that works ([0043](0043-go-on-and-message.md)).
