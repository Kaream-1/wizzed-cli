# 17. Claims between devices

27 December 2026, work package WP4.01, **part A** (R1-11 to R1-14). The specification, sections 3.1 and 4, stays the source. Part A works against a bare repository on this computer. **Part B**, 28 December 2026, tried it between two devices through GitHub; the second one was a WSL system on the same computer.

## Interfaces
| Part | Offers | Rule |
|---|---|---|
| `core/coordination.js` | `address`, `read`, `commit`, `push` | Only carries: one branch, one file, one expected commit. A push ends as `done`, `refused` or `unknown`. What later packages share (handoff, evidence, journal) goes through it too |
| `core/shared-claim.js` | `mustBeFree`, `mayTakeOver`, `take`, `resolve`, `guard`, `whileHeld`, `release` | The only place that knows when a claim counts for all devices |
| `core/resume.js` | `wz claim` with `--renew`, `--takeover`, `--resolve` | |

New optional fields in version 1: `coordination.repository` in the device settings, `renewedAt` in a claim. **Without `coordination` nothing changes:** claims hold on this device, as in Phase 1.

## Decisions
- **The push decides, never a look before it.** It names the commit that it expects, or that there is none. A refused push asks who holds the package; if nobody does, it is sent again.
- **"Refused" and "unknown" are kept apart.** Only a line in which the other side says no is a refusal. Everything else, also 30 seconds without an answer, is unknown.
- **The open claim is written down before the push,** in `state/pending-claims/<project>/<package>.json`, so a `wz` that is ended by force leaves its trace. The specification named one file for the device; one for each package does not stop the others.
- **`--resolve` sends the same commit once more** if it finds neither our claim nor another one. A push that is still on its way can arrive later, but it is the same claim.
- **The clock of the watch is the running time of the computer,** which nobody can set. After a restart the watch begins again. The time in a claim is for people. Its holder alone uses it, to know when to renew.
- **A guard before every write.** `wz` asks for the claim before it writes evidence, a review or a reason, before it pushes, and once a minute while checks or a session run. An answer counts for 10 minutes in one process: the claim is then at most 20 minutes old, and nobody can take it over before 30.
- **Who lost a claim also loses the local one.** Then the evidence store refuses, without a second rule. Branch and worktree stay.
- **A claim is never the first branch of the coordination repository** (part B). GitHub makes the first branch of an empty repository its main one and never deletes it, so the first claim could not be given back. Before the first thing that a device sends, `coordination.js` looks once, and gives an empty repository a branch `main`. If a claim is the main branch all the same, `--release` says so.
- **Each claim gets its own branch and worktree.** After a takeover it begins at the last commit that the old holder pushed.
- **Repeated checks of finished packages** hold those packages only on this device. They are no work on them.

## Measured
On one laptop with 4 cores, at 100 % load because a CI ran on it. Starting Git alone takes about 0.25 s there.

| Trial | Result |
|---|---|
| 100 races between 2 devices, a repository on this computer | 100 times exactly one winner, 55 to 45. The loser always learned who holds the package |
| 8 races between 3 devices | 8 times exactly one winner |
| A push that was decided before another device won (`test/claim-race.test.js`) | Refused, for a claim and for a takeover. With the lease removed on purpose, only this test fails: Git itself already refuses pushes of the same instant, so the races alone do not prove the lease |
| One claim in such a race, without the recovery | middle 6 to 7 s, slowest 18 s |
| `wz claim` alone, a small project | 10.3 s: the state twice 4.5 s, commit and push 2 s, the worktree 1.3 s |
| `wz claim --renew` | 4.4 s: 0.5 s to ask, 1.5 s for commit and push |

**Part B, between Windows and a WSL system, through a private repository on GitHub:**

| Trial | Result |
|---|---|
| 100 races, 4 side by side (`test/T1-11.test.js`) | 100 times exactly one winner, 50 to 50. The loser always learned who holds the package, and GitHub held the claim of the winner |
| The same without a start for the slower device | 100 times one winner, and always the same device: Git starts more slowly in Windows. So the test gives it a start that changes after each race |
| A push that was decided before the other device won | Refused, for a claim and for a takeover |
| Network cut before and after the push, on either device | Unknown each time, and `--resolve` found the truth |
| Takeover, in both directions, clocks 4 hours apart | Refused at 28 minutes, done after 30.3 and 30.4 real minutes. A claim that was renewed after 10 minutes had to be watched anew. The old holder changed nothing any more |
| One claim alone | 3.6 s; a refusal 4.5 s |
| One claim in the 100 close races | middle 12.9 s, slowest 31.3 s, with 8 claims at a time on one computer that also ran the takeover |
| Requests that GitHub accepts | None was refused at more than 200 claims in 9 minutes. Where its limit lies was not looked for |

The goal of 15 seconds holds for a claim alone, and not for every claim in a race under full load. **30 minutes for a takeover and 10 for a renewal stay as they are:** a claim that is renewed late is then still 10 minutes away from a takeover. Part B kept both.

## Limits
- **Both devices of part B are one computer** with one connection to the network. Two computers in two places were not tried. The same tests run there without a change ([steps](../develop.md#two-real-devices)).
- **The first branch of an empty repository on GitHub was seen with a claim made before the repair.** The repair is proven against a repository that behaves in the same way, not against a new one on GitHub.
- **`wz handoff` comes with WP4.05.** Until then R1-13 is proven only for `--renew`, `--release` and `wz check`. That is why `test/claim-takeover.test.js` does not have the number of its requirement.
- **Without a network the holder of a shared claim cannot run `wz check`:** nobody could tell whether the claim still holds. It ends with 5.
- **A session that runs while its package is taken over is not stopped.** Its work stays on its own branch, and nothing of it is pushed or recorded.
- **`wz run` does not know work of another device.** It goes on with the branch that this device knows. The shared journal comes with WP4.10, the handoff between devices with WP4.05.
- **The list of projects of a device (R1-15) and the approval are not asked yet.** WP4.03.
- If the clock of the holder is set back between two commands, its next renewal can come up to 10 minutes late.
