# 31. Known findings

28 December 2026, work package WP2.09 (R2-32, R2-33). The specification, section 3.5, stays the source. How it is used: [Leave a finding for now](../use.md#leave-a-finding-for-now). The scans around it: [0008](0008-scanners.md); the security pass: [0026](0026-security-pass.md).

## Interfaces that later packages build on
| Part | Offers | Rule |
|---|---|---|
| `core/known-findings.js` | `load(root, target)` → `{ entries, fault }` | The only place that reads `.wizzed/known-findings.json`. With a fault nothing is known. Always give it the target branch, never the change |
| | `find(list, source, keys)` → `{ entry }`, `{ ended }` or `{}` | The end date is judged here and nowhere else |
| | `proposal`, `proposalLines` | Every tool that offers an entry offers it like this, without a reason: that is the owner's to say |
| | `summary(root, target)` → `{ count, until, ended, fault }` | What the approval page shows. The milestone page (E3-11) can use the same |
| `runScans` of `core/scan.js` | `target` in its first argument | Without it nothing is known |
| `verdict` of `core/evidence.js` | `known` and `ended` in the state of a check | Evidence that rests on a known finding ends with its end date |

## Decisions where the specification is silent
### The list
- **Only the target branch counts.** The change that brings an entry is protected, because the file lies under `.wizzed/`, and it gets no use of its own entry.
- **A list that is not valid makes nothing known.** It is said (`KNOWN_FINDINGS_INVALID`) and stops nothing by itself: the findings that it named block again. A change that brings such a list fails its own check, `wz.known-findings`. That check says only whether the list can be used, not whether it is right.
- **`wz` never writes the list.** A scan or a pass that failed prints entries that are ready to add, with an empty id and an empty reason. As they are, they are not valid.
- **The last day counts.** The proposed end date lies 90 days ahead.

### What is the same finding
| Source | Key | Known only if |
|---|---|---|
| `dependencies` | Number of the weakness, name of the part, and the list | The target branch has it too, as often and as severe. The same version, or another version of the same part whose number is not higher |
| `secrets` | Rule, path and fingerprint of the whole lines | The same lines stood in this file before, or the entry says `falseAlarm` |
| `security` | Path and fingerprint of the line | The reviewer names the entry, and code finds the line on the target branch, the finding at most 10 lines away, no higher severity, and no second finding for the same entry |

- **The lists of the target branch are scanned too, in a run of their own.** So a list there that nobody can read does not spoil a change that repairs it: a warning says that nothing could be compared (`KNOWN_NOT_COMPARED`). This happens only if an entry fits, because the data is read a second time.
- **Severity in three steps:** 9 and more of 10 is critical, 7 and more major, below that minor. A weakness without a number is major.
- **The reviewer of a security pass sees the entries,** because only somebody who reads the code can say that two findings are the same fault. Everything that code can check is checked by code: the change could try to talk the reviewer into it. If a check fails, the finding counts, and `notChecked` says why. Without entries the task of the reviewer is unchanged, letter for letter.
- **Entries for security findings also hold `claim` and `entry`.** Without them nobody could tell two findings at one place apart.
- **A failed test cannot be named at all:** there is no source for it.

### A text that is no secret
- **The owner decided on 28 December 2026 that an entry may also clear a new false alarm, but only of the secret scanner.** An entry with `falseAlarm` names one exact text in one file. A new dependency with a published weakness still blocks: that is a fact and no mistake of a scanner.
- **A real key is never accepted this way.** An entry without `falseAlarm` needs `secretReplacedAt`, a day that is not in the future, and it covers only a line that stood there before. A key in a new place blocks, even if it was replaced.
- **The same commit can become ready afterwards.** Only the scan runs again, and nobody has to write the branch again.
- **`wz run` pushes such a branch,** because its own look for secrets reads the same list.

### Evidence
- **What passed through a known finding passed until its first end date.** After that it is `outdated`, also if nothing else changed.
- **Another list outdates only the scans that failed or that used it.** Every other result stays.
- **A CI that passed earlier does not count against a failure through an ended entry.** For every other difference the CI still wins (R2-23).
- **A security record is not made again when an entry ends or goes:** its finding simply counts again. A new entry that could fit one of its findings asks for a new pass.

### Formats
- **Only new optional fields:** `knownFindings` and `knownEnded` in the evidence, `known` in a finding of a review.

## Tried
- **With stand-ins for the engines and the agent:** T2-32 and T2-33.
- **With the real engines** and invented data on weaknesses: an old weakness and a planted text pass with the entries that `wz` proposed, and a new weakness blocks.

## Limits
- **A moved file is a new place.** Its findings block until an entry names the new path.
- **A false alarm in the message of a commit cannot be named.** The owner's yes was for a text in a file. Write the message again.
- **Whether two security findings are the same fault is the opinion of a reviewer,** within the limits that code checks. No real session has judged this yet.
- **Nobody is told before an end date comes,** except on the approval page, which names the next one.
