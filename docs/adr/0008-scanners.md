# 8. The two scanners, and weakened tests

25 December 2026, work package WP1.07 (R2-11 to R2-13). The specification stays the source.

## Interfaces that later packages build on
| Part | Offers | Rule |
|---|---|---|
| `core/scan.js` | `scansFor(root, commit, paths)`, `runScans(at, scans, tools)` | Results have the form of `runChecks`, with `findings`, and never the text of a secret |
| `core/weakened.js` | `weakened(profile, files)`, `inChange(root, profile, change, commit)` → `[{ key, kind, file, message }]` | Languages and test tools are data in `schema/defaults.json` and in the profile |
| `core/reasons.js` | `answered`, `missing`, `notes`, `give` | One way for every report that needs a reason, also for R2-37 (WP1.10) |
| `core/git.js` | `readObjects(cwd, names, most)` | Many objects with two starts of Git |
| `core/check.js` | `runChecks(…, { held })` | The scans and the checks share one controller, because opening it takes over a second on Windows |
| `engines/wrappers/<id>.js` | Words, exit codes and answers of one engine | The only file that changes when another engine takes the place of this one |
| `engines/deno-lock.js` | `isList(file)`, `read(text)` → parts of npm, other parts, and what the project asks for | It throws on everything that it does not understand. The wrapper of the scanner, `engines/lists.js` and `engines/named.js` use it |
| `engines/cases/<id>.js` | Planted cases, `look(run, folder)` → found, missed, false alarms | No text in the repository looks like a key; the cases are put together while they run |

New optional field in version 1 of the evidence: `dataAt`, how old the data on known weaknesses was. IDs that begin with `wz.` belong to Wizzed; a profile may not use them.

## The comparison
30 planted secrets and 8 harmless texts, both engines with their usual settings, on Windows.

| | Gitleaks 8.30.1 | Betterleaks 2.0.3 |
|---|---|---|
| Planted secrets found | 28 | 29 |
| Harmless texts reported | 0 | 1, `PASSWORD=changeme`, marked as unsure |
| Kinds of keys | 222 | 502 |
| Small folder | about 1 s | 0.2 to 0.6 s |
| False alarms in this repository and in the documents of npm | 0 | 0 |
| To fetch, Windows and Linux | 8.4 and 8.2 MB | 12.1 and 11.9 MB |
| Last release | 21 March 2026, only security repairs | 16 December 2026 |

**Betterleaks is used.** Asking the maker of a key whether it is valid stays off. Not compared: real keys that leaked. OSV-Scanner 2.8.1 is the second engine; the plan named no other.

## Secrets (`wz.secrets`, in every final check)
- **Every new file and message of the commits is scanned, not their differences.** So a later commit, a merge or an attribute of the project hides nothing.
- **Marks in a text that ask to be left out do not count.** The change could bring them itself.
- **The engine leaves out files by their name,** such as `bootstrap.js`, `*.svg`, lists of parts and everything under `node_modules/`. `wz` gives it such files under a plain name. A clear key there fails; a mere guess there is a warning, because in 530 files of other makers there were 17 guesses, and the 12 that were looked at were examples in documentation. The planted cases compare the list with the one of the engine, so a new version cannot leave out more in silence.
- **Both engines miss text in UTF-16.** `wz` turns it into the usual form first.
- **A line that stood in the same file before is a warning** (`OLD_SECRETS`), and so is a guess about a simple text (`POSSIBLE_SECRETS`).

## Known weaknesses (`wz.weaknesses`, if a list of dependencies changed)
- **`wz` fetches the data as a whole, so nobody learns which parts a project uses.** Decided here: it is at most 24 hours old. Without a network and with older data the scan did not run (`network_absent`), and the commit is not ready.
- **Every known weakness in a changed list fails,** also one that was there before, unless the owner left it for now ([0031](0031-known-findings.md)).
- **Only the list is read.** The engine would otherwise look for the use of a part with tools of the language, on the code of the project. Settings beside a list do not count.
- **Every change of such a list is careful,** also a removal. The class follows from the path alone, so it needs no engine.
- Cost, measured once: npm 226 MB in 80 s, PyPI 39 MB, Go 13, Maven 11, crates.io 4, NuGet 3. A scan with the data of npm and PyPI took 42 s, one with npm through `wz` 66 s on a busy computer: almost all of it is reading the data, not the size of the project.
- **Tried with the real address** on 25 December 2026: `wz` fetched the data for NuGet itself (3 MB, the whole scan took 5 s), found a published weakness of an old version, and did not fetch again for the next commit.
- **`wz` reads `deno.lock` itself** (26 December 2026). OSV-Scanner 2.8.1 stops with 127, "could not determine extractor suitable to this file", and no newer version exists; [a reader for it](https://github.com/google/osv-scalibr/pull/2132) has waited in its library since May 2026. So there is nothing good to take, which rule 8 asks for. `wz` writes the parts of npm into a `package-lock.json` in its scratch folder, and the engine compares that one. Every part must come back in its answer, otherwise the scan failed. When a version of the engine reads `deno.lock` well, `engines/deno-lock.js` can go.
- **Its forms:** 2, 3, 4 and 5, compared with lists that Deno 1.36.4, 1.46.3, 2.0.6 and 2.9.10 wrote for one project, and the first one, which has only addresses. Another form or a broken file is a fault.
- **Tried on 26 December 2026** with two unchanged lists of Deno 2.9.10 and 1.46.3, the real engine, the whole data for npm and the real registries: found were 6 and 5 published weaknesses (lodash 4.17.20, semver 7.5.0, esbuild 0.21.5), the install script of esbuild, one old part that the project names, and every part of JSR and from `deno.land`.
- **Parts of JSR and code from an address are not compared,** because nobody publishes known weaknesses for them. The scan can pass, and always says how many there are (`NOT_COMPARED`). `wz.intake` makes each new one a finding ([0011](0011-what-comes-in.md)).

## Weakened tests
- Reported: a deleted test or file of tests, a new mark that switches a test off or leaves only one on, a lower minimum, a higher maximum, a limit that is gone. Quiet: a moved or renamed test, a stricter limit, another order or indentation.
- **The reason:** `wz check --reason <key> "<text>"`, by the holder of the package. It is an entry of the journal, with who and when.
- **The key belongs to what was weakened,** not to the commit. So a reason stays when more commits follow, and covers nothing else.
- **Without a reason `--final` ends with 4 before any check runs.** So no evidence can make the commit ready.

## Limits
- **A false alarm needs the owner.** If the engine takes a harmless text for a key, an entry in the list of known findings can say so ([0031](0031-known-findings.md)). A real key that a later commit removed has no such way: exchange it, and write the branch again without it.
- Pictures and fonts are not looked at. Files over 100 MB are named (`NOT_SCANNED`), and not scanned.
- A test in a language that no pattern knows is noticed only if its whole file goes, or with the marks of the profile.
- The journal does not travel before Phase 4, so CI (WP1.08) cannot see a reason.
- The licence texts of the parts inside the two engines are not collected.

## Engines and sources, accepted by the owner on 25 December 2026
The owner accepted Betterleaks 2.0.3, OSV-Scanner 2.8.1 and these three sources.

| Source | For |
|---|---|
| `github.com/betterleaks/betterleaks` | The engine `secrets` |
| `github.com/google/osv-scanner` | The engine `weaknesses` |
| `osv-vulnerabilities.storage.googleapis.com` | The data on known weaknesses, as a whole. It is told only the package manager, never a part |
