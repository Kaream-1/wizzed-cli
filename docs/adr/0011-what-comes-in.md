# 11. What a project takes in

25 December 2026, work package WP1.09 (R2-35, R2-36). The specification stays the source.

## Interfaces that later packages build on
| Part | Offers | Rule |
|---|---|---|
| `core/intake.js` | `needed(root, target, paths, at)` → the check `wz.intake`; `look(root, target, tools)` for `wz doctor`; `permitted(licence, allowed)` | It names no package manager and no registry. The rules come from the target branch |
| `core/scan.js` | `partsOf(folder, lists, tools)` → `{ parts, foreign }` or `{ stopped }` | OSV-Scanner reads the lists without any data and asks nobody. A list that it cannot read is a fault, never an empty list |
| `engines/registries.js` | `look(kind, name, version)`, `filesOf(archive, wanted)`, `codeOf(repository)` | The only file that knows how a registry answers |
| `engines/lists.js` | `places(file, text)`, `direct(file, text)` | From where a list takes a part |
| `engines/named.js` | `named(file, text, other)`, `beside(file)` | Whether the project names a part itself: yes, no, or `null` if the list does not tell. `beside` is the file next to the list that some lists need |
| `engines/licence-texts.js` | `nameOf(text)` | One of eight usual licences, or `null` |
| `engines/versions.js` | `semver`, `python`: `read(text)`, `compare(a, b)` | The order of versions as the registry defines it |
| `engines/much-used.js` | `resembled(kind, name)` | The much used name that this one is almost, or `null`. Lists: npm and PyPI. Without a list for the registry always `null` |

New optional fields in version 1 of the formats: `parts` in the evidence (kind, name, version, source, licence, date, exception), and `scripts` for a package manager in `intake.json`. Evidence is outdated when `.wizzed/intake.json` changes on the target branch, as it is with the profile.

## Decisions where the specification is silent
- **`wz` compares the publication date itself.** Most package managers do not apply their waiting time when they install from a lock file (see the trials), and in a pull request the lock file is what counts.
- **New is every version that no changed list had before.** Licence, scripts and care can change with a version. The same version from another place is new too, and so is a part that only came along before and that the project names itself now.
- **Without `.wizzed/intake.json` the check does not run.** The answer has the warning `NO_INTAKE`, and `wz doctor` reports it as an error. Nothing can be compared with rules that do not exist; the same way as documents that the profile does not name.
- **The setting of a package manager must be on in the commit**, seen with its own command. If the command gives another answer, the check fails; if the program is absent, the check did not run. A setting in the user profile of the device counts as well, because the command shows both.
- **An exception** holds for one part in one version until its day, and only from the target branch. It covers everything found about that part. The log prints entries that the owner can take over.
- **Age alone counts only for parts that the project names itself** (the owner, 25 December 2026: "Only direct parts"). Archived, withdrawn and given up count for every part. If a list does not tell who names a part, its age counts, and the finding says that. If nobody can tell whether the code of a part was archived, a note names the part.
- **A licence is read twice:** what the registry says, and the licence files in the archive. So a part that calls itself MIT and brings the Commons Clause is found. If the registry names none, or only "BSD License", the whole text decides. One sentence more, and the text counts as unknown.
- **A part from another place is not looked up in the usual registry.** Its name could be private, and a part with the same name in the registry would be the wrong one. It is a finding with the name of the place.

## Proof of origin and similar names, 31 December 2026
Added to R2-36 in the part that was built already. The idea of both comes from GuardDog (Apache-2.0); the code is our own.

- **A lost proof of origin is a finding,** for npm (`dist.attestations`) and PyPI (`provenance` of each file). Both stand in the answer that `wz` gets anyway, so nobody else is asked. Whoever steals the sign-in of a maker can publish, but usually not from the place where the maker builds.
- **"Earlier" means in order and in time.** So a repair of version 1 is no loss because version 2 has a proof. A new main version does count, because a thief can choose the number.
- **After 90 days it is a habit.** FastAPI stopped giving a proof; without this rule each of its versions would be a finding for ever. A false version is usually taken away long before that.
- **A Python version has the proof only if each of its files has it,** because a file can be added to an old version.
- **A name is compared once,** when the project takes the part for the first time. It is a finding if one letter is more, less or another one, if two neighbours changed places, or if the same words stand in another order. In names with a scope only the scopes are compared. Much used names under five letters are left out: they are close to each other by chance.
- **The list for npm** is `engines/much-used/npm.json`: names and scopes of the 5,000 parts that are loaded most, from the package `npm-high-impact` 1.14.0 (MIT, 7 December 2026). Other usual names from there are never a finding. `node engines/renew-names.js npm <folder> <day>` writes it anew; the package is only read as text. `wz` asks nobody for it.

| Measured with real parts, 31 December 2026 | Findings |
|---|---|
| Lost proof: lists of Express, Next, and Vitest with ESLint and TypeScript, 284 names | 0 |
| Lost proof: each finished version of 24 months of 452 much used npm parts, 7,650 versions | 15, in 9 parts. Without the 90 days 19 |
| Lost proof: the same for 107 much used Python parts, 3,807 versions | 34, in 3 parts, 33 of them FastAPI and Typer when they stopped. Without the 90 days about 150 |
| Similar name: five lists with 1,321 names | 0 |
| Similar name: 1,239 names that a search in npm shows and that are not in the list of usual names | 10, such as `csv-loader` and `css-loader` |

In all of them the proof was really gone; whether somebody meant harm was not looked at, and nothing points to it. So a finding says "look", not "this is false".

## Python names, moved proofs and new parts, 1 January 2027
Three additions to the section above.

- **The list for Python** is `engines/much-used/PyPI.json`: the 5,000 names that are loaded most, from [Top PyPI Packages](https://github.com/hugovk/top-pypi-packages), release 2026.12 of 1 December 2026. The repository has no licence file; its maker [states CC BY 4.0](https://github.com/hugovk/top-pypi-packages/issues/78). Only the names were taken. `node engines/renew-names.js PyPI <file> <release>` writes it anew. Capitals, `-`, `_` and `.` make no other name in Python, so both sides are compared in one form.
- **A proof that names another place of the code** than the newest proof before it is a finding with the rule `proof`, for npm and PyPI. Only the place counts, not the workflow: makers rename those. `wz` asks the same registry for two proofs more. A form that it does not understand is no finding.
- **A part that is new altogether** is a finding with the rule `young` if the project did not have it and its oldest version is under 30 days old. A false part with a name of its own resembles nothing, but it is new. For npm and PyPI only, because only there it was measured. If the version is too new for the project's waiting time, that alone is said.
- **Parts that are known as malicious** were found before already, under any name: `wz.weaknesses` compares with the whole data of OSV, and on 1 January 2027 that held 226,543 entries for npm and 12,357 for PyPI. Now the finding says so in words, and the planted cases of the engine hold one.

| Measured with real parts, 1 January 2027 | Findings |
|---|---|
| Similar name: 2,256 names that 700 real Python parts need | 11, ten of them one family (`types-aiobotocore-…`) |
| Similar name: 3,000 names of PyPI by chance, most of them hardly used | 32 |
| Moved proof: 765 pairs of versions of 217 much used npm parts | 2, both real moves |
| Moved proof: newest version of 350 much used Python parts | 1, a real move |
| New altogether: 318 parts of Express, Next, Vitest with ESLint and TypeScript, Vite with Svelte | 0. With 90 days it would be 15 |
| New altogether: 350 much used Python parts | 0 |
| For comparison, 239 malicious npm parts of 2026 that still have a date | 206 became known in the first 30 days of their name, 192 in the first three |

## The signature of the proof, 1 January 2027
Until now `wz` believed the registry that a proof is genuine. Now it verifies it with the library of Sigstore itself (`sigstore-js`, Apache-2.0), the engine `provenance` ([0006](0006-engines.md)). Own code for signatures would be a risk. The owner said yes to this engine on 1 January 2027.

- **What is verified,** for each new part of npm and PyPI whose registry names a proof: the signature, the certificate, the entry in the public log, that the proof is about this file (name and checksum), and that the place of the code it claims is the one in the certificate. The last point matters because the signer writes the proof: somebody could sign with a place of their own and name another one.
- **A proof that fails is a finding** with the rule `proof`.
- **One that cannot be judged is a note:** it stands in a log that this release does not know, has an unknown form, or the registry does not hand it out. Sigstore starts new logs from time to time; if that were a finding, every new part would be one until the next release of Wizzed.
- **Without the engine the check did not run** (`missing_need: provenance`), if a new part has a proof. Findings are still said.
- **It asks nobody new.** The proofs come from `registry.npmjs.org` and `pypi.org`. The keys are a fixed copy from `@sigstore/tuf`, which the release brings; the program that would fetch newer ones is left out.
- **Of a Python version the five newest files** are verified, because one version can have a hundred, and a file that somebody adds later is among the newest.

| Measured with real parts, 1 January 2027, newest versions, chosen by chance from the much used names | Result |
|---|---|
| 512 real proofs: 163 parts of npm, 349 files of 130 Python parts | All good, no false alarm, none unknown |
| Eight forgeries of each of them, 4,096 | All refused |

The forgeries: another file in the statement, one bit of the signature, signed with a key of its own, not in the log, another time in the log, a place that did not sign, and the real proof at another file or another part. Two real proofs with the same forgeries are the planted cases of the engine.

## Who is asked
New addresses that `wz` calls during `wz check --final` and `wz check --ci`, only for new parts, with an answer kept for 24 hours:

| Address | Learns |
|---|---|
| `registry.npmjs.org` · `pypi.org`, `files.pythonhosted.org` (also for the proof of origin) · `crates.io`, `static.crates.io` · `proxy.golang.org` · `api.nuget.org` · `pub.dev` | Name and version of each new part of its kind. The package manager tells the same registry the same when it installs |
| `api.github.com` | The place of the code of parts without a release for 12 months, and of copied components. 60 questions an hour without signing in; after that the date of the release alone counts, and a note says so |

**The owner accepted these sources on 25 December 2026:** the public registries of npm, PyPI, crates.io, Go, NuGet and Pub, with the addresses above, and GitHub. Another registry needs a new yes.

Nothing else of the project is sent. No service is used that would learn all parts of a project in one place, such as deps.dev. **A private name can still get out:** if a list does not say that a part comes from a private registry, for example because only a file on the device says it, the usual registry is asked for that name.

## Trials with the package managers, 25 December 2026
Tried in containers with a waiting time of years, so that every version is too new. When resolving, every one of them refused. Installing from a lock file that was made without the setting:

| Package manager | Setting | Applied from a lock file | Shown by |
|---|---|---|---|
| npm 11.21.3, 12.2.3 | `min-release-age`, days | no | `npm config get min-release-age` |
| pnpm 10.34.10 | `minimumReleaseAge`, minutes | no | `pnpm config get minimumReleaseAge` |
| pnpm 11.29.1 | the same | **yes** | the same |
| Yarn 4.19.0 | `npmMinimalAgeGate` | no | `yarn config get npmMinimalAgeGate` |
| Bun 1.5.0 | `minimumReleaseAge` in `bunfig.toml`, seconds | no | a command that prints the file |
| Deno 2.9.10 | `minimumDependencyAge` | no | a command that prints the file |
| uv 0.14.0 | `exclude-newer = "3 days"` | `sync` and `sync --locked` **yes**, `sync --frozen` no | a command that prints the file |
| pip 26.3.1 | `uploaded-prior-to = P3D` | **yes**, also with checksums | `pip config get install.uploaded-prior-to` |
| Poetry 2.5.3 | `solver.min-release-age` | no | `poetry config solver.min-release-age` |
| Cargo 1.100.1 | `registry.global-min-publish-age` | no | a command that prints the file: stable Cargo has none that shows it |
| Composer 2.11.4 | `config.policy.cooldown.period`, such as `"3 days"` | no | `composer config policy.cooldown.period` |

Only read, not tried: Bundler has a waiting time since June 2026; none is known for NuGet, Go, pub, Maven and Gradle. npm 12 runs install scripts only if they are allowed by name, npm 11 runs them all. `wz doctor` takes what is possible from `defaults.intake.managers`.

A recipe for `.wizzed/intake.json`. Both commands were tried with npm 11.8.0:
```json
{ "name": "npm", "probe": ["npm", "config", "get", "min-release-age"], "match": "^[3-9]$",
  "scripts": { "probe": ["npm", "config", "get", "ignore-scripts"], "match": "^true$" } }
```

**An old npm shows the setting although it does not know it.** npm 11.8.0 printed it from `.npmrc`. So the command proves that the setting is written down, not that this version applies it. `wz` compares the date itself anyway.

## Trials with real parts, 25 December 2026
- **Three days:** of freshly resolved parts, 0 of 65 (Express), 0 of 66 (Next) and 22 of 160 (Vitest, ESLint and TypeScript) were younger. With 14 days it would be 58 of 160. Three days is a sensible value.
- **24 months without a change:** 25 of the 65 parts of Express, 2 of 66 of Next and 32 of 160 of the third project have no newer release. Counting changes to the code, 13 of 65 of Express are left. Most are small and finished, not given up. For this reason the owner limited age alone to parts that the project names itself.
- **Who names a part:** compared with real lists for three named parts, one of them under another name, and what they bring along: npm (forms 1 and 3), pnpm 7, 10 and 11, Yarn 1 and 4, Bun, uv, Poetry, `requirements.txt` from uv, Cargo. Each told exactly the named ones. Go, NuGet and Pub were tested only with small lists written by hand.
- **The rule with the real engine and the real registries,** 88 new parts of Express, Flask and Uvicorn: 2 findings about care, against 17 if the age of every part counted. Found were one archived part that only comes along, and one old part that the project names.
- **Licence texts of 101 real parts:** 93 files recognised, before the repair 53. Not recognised are mixtures and texts with extra sentences; they are findings if the registry names no licence.
- **The whole check with the real engine and the real registries** in a sample project with seven lists: 14 findings, each looked at and right. This trial showed that the engine calls a part from a branch by the name of the registry and leaves out addresses in `requirements.txt`; `engines/lists.js` is the answer to that.

## Limits
- A manifest without a lock file is not seen, and neither is code that somebody pasted into an own file. Copied components are recognised by their folder (`vendor`, `third_party`) or by `.min.js`, or by their entry in `third-party.json`.
- **`deno.lock`:** `wz` reads it itself, because OSV-Scanner cannot ([0008](0008-scanners.md)). Its parts of npm are judged like all others. **Each new part of JSR is a finding,** because JSR is not among the accepted sources; the owner can write an exception. So is code that is imported from an address: all files below one version, such as `deno.land/std` 0.200.0, are one part, and without a version each file is one, with the beginning of its checksum as version. Deno 2.9.10 left out parts from GitHub and from an archive that `package.json` named; what the list does not name, nobody sees.
- Packagist, Maven, Gradle, RubyGems, JSR and others: `wz` cannot ask them, so each new part is a finding.
- A company registry as well: each new part needs an exception.
- **A proof of origin** is looked for only at npm and PyPI. A part that never had one gives no sign. A genuine proof says where a part was built, not that its code is good: somebody who can change the code at that place, or start its build, gets a genuine proof.
- **Similar names** are compared only for npm and PyPI. The lists are of one day; some much used names can have got there by false numbers. Two known words put together are not seen.
- **A false part with a name of its own** is seen if it is published as malicious or under 30 days old. One that is older and that nobody has reported is not seen, and neither is a good old part that changed hands, unless its proof shows it.
- Go gives the date of a commit, which its author can choose.
- Install scripts are known only for npm and for Python parts without a ready file. Cargo, Bundler and pub run code of a part when they build; `wz doctor` says so.
- Archives over 30 MB are not read. A note says so; the licence that the registry names then counts alone.
- For a copied component whose source is not on GitHub, a note says that care is not known.
- **Some lists do not tell which parts the project names itself:** `requirements.txt` without the notes `# via`, `pylock.toml`, `packages.config`, and old forms of npm and Yarn, and Poetry, without a readable `package.json` or `pyproject.toml` beside them. Yarn 1 and the first form of npm with workspaces do not tell either. There the age of every part counts. In `deno.lock` it is not told for a part that stands only in code, if the list also has parts of JSR or code from an address.
- A part that is archived and had a release in the last 12 months is not noticed, because the place of its code is asked only after that.
- In CI many projects share one address, so the 60 questions to GitHub can be used up by others.
