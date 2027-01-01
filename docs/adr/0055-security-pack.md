# 55. The security pack

1 January 2027, work package WP6.18 (R6-21, R6-25, R6-35).

## Interfaces that later packages build on
| Part | Offers | Rule |
|---|---|---|
| `packs/security/code.js` | `search(folder)`: the weaknesses in the own code of a component · `surroundings(home, place)`: the variables without which the engine does not start everywhere | Whoever starts the engine uses `surroundings` |
| `packs/security/rules.js` | `together(folders, languages)`: the rules for one run, from those of the maker and our own | Nothing of the maker's rules is stored in Wizzed |
| `packs/security/level.js` | `stand`: a component against its level of ASVS · `traitsOf`: the traits of the component in a folder | |
| `without(root, at)` and `sayWithout` in `core/gaps.js` | The standard packs that a project does without, and the sentence for the owner | Every page for the owner that says how far a proof reaches shows them |
| `engines/cases/code-weaknesses.js` | 30 weaknesses in three forms, `measure` and the mark | A new version of the engine has to find what the present one finds |

## Decisions where the specification is silent
- **Only the core of Semgrep, without its Python part.** One file for each system, no other package. The part for sign-in, usage reports and questions about updates is not installed at all.
- **The maker's rules without those of which the maker says that their alarms are uncertain** (confidence LOW), and without `express-path-join-resolve-traversal`, which also speaks where the code is right. On the sound forms of the planted cases the uncertain ones gave 9 of the 10 false alarms.
- **Own rules only for what the maker's rules missed** in the planted cases (`packs/security/own/`).
- **An alarm counts as a find only if its rule speaks of this kind of weakness (CWE).** Otherwise a rule that fires in nearly every file would look like a good one. This condition came after the first run and is stricter than the mark.
- **No comment in the code silences the search.** An exception stands in `security.json` with a reason, and the page of a change shows that the file changed.
- **What was not searched is no pass.** The engine ends with 0 and no alarm when a rule is broken or a file took too long. So the check refuses a broken rule, calls a file that was not searched to its end a fault, and names parts that could not be read, files over 1 MB and languages without rules.
- **An open requirement of ASVS fails nothing.** If it did, somebody would write "proven" to get on. It is counted, and a "proven" needs a file that exists.
- **`level` has the purpose `other`.** Only the search says something about the safety of the code, so only `code` closes the gap that `wz check` names when nothing proves that a component is safe.
- **The level is the choice of the owner, and nothing proposes one yet.** The proposal from the security profile (R6-25, R3-68) comes with that profile in WP3.18.
- **No text of ASVS is copied,** only numbers and levels (`asvs.json`), because of its licence.
- **A standard pack that was left out is a warning on both pages of the owner,** but not one that stands against the advice to accept: the reason is known and nothing about it is new.

## Measured
The mark was fixed before the first run: with the maker's rules and ours all 30 weaknesses as they are usually written, at least 24 of 30 in another form, at most one alarm on 30 right ways.

| On the planted cases, 9 kinds of files | Usual form | Other form | False alarms |
|---|---|---|---|
| The maker's rules alone | 11 of 30 | 11 of 30 | 0 |
| With our own | 30 of 30 | 30 of 30 | 0 |

- **The 30 of 30 in another form is weak evidence.** The same session wrote both forms and the rules. One of them, `js-page`, was missed at first, and its rule was written after that was seen.
- **Evidence that we did not write:** OWASP Juice Shop 20.5.0, a training application, 114 files, 6 to 14 seconds. Among 43 alarms are both marked SQL injections, the marked NoSQL injection, an open redirect, a request to an address that the user chooses, evaluated text and a signing key in the code. About 8 of its 22 marked lines are hit. The others are faults of thinking, such as a missing question whose data this is, and no rule of this kind sees them. One own rule was changed after this run, so the application is no longer unseen for it.
- **On 225 files of Wizzed itself:** one alarm, and it is a false one (`packs/interface/browser.js`: the folder is compared two lines further down).
- **The sample application:** five planted weaknesses found, the clean one quiet.
- **Windows and Linux:** the same result on both. So it runs directly on Windows, and no isolation is needed.

## Traps
- On Windows the engine opens a socket in its folder for temporary files. The path may have at most 107 characters, and some folders of programs from the store take no sockets.
- On Linux it does not start without a list of certificates, although it asks nobody. It gets a list with one.

## Limits
- The search looks at one file at a time. A value that travels through several files is not followed.
- Names of parts such as `req` and `res` matter to some rules. Unusual names can hide a weakness.
- The licence of the maker's rules allows only the own internal use. So they are never passed on, and each installation fetches them from GitHub. Whether the check of a product for a customer counts as internal is open.
- GitHub makes the archive of the rules when it is asked for. If its packing ever changes, the checksum does not fit and the installation stops. Then the entry is renewed.
