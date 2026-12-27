# 9. Documentation: kinds, links, examples, entry points

25 December 2026, work package WP1.14 (R1-30 to R1-33). The specification, section 5.15, stays the source.

## Interfaces that later packages build on
| Part | Offers | Rule |
|---|---|---|
| `core/check.js` | `builtIn(profile, { commit, base })` | The checks that `wz` itself brings. Each is `{ id, purpose, stage, needs, work }`; `work` stands in place of `run` and gives `{ result, reason, message, notes }`. They get evidence and count for `ready` like every other check |
| `core/profile.js` | IDs that begin with `wz.` are refused in a profile | They belong to `builtIn` |
| `core/documents.js` | `missing`, `absent`, `deadLinks`, `undocumented`, `checks` | Reads from Git, never from the worktree |
| `core/markdown.js` | `read(file, text)` → links, anchors, blocks, marks | Markdown and HTML |
| `core/examples.js` | `find`, `run` | Knows the marks |
| `core/copy.js` | `atCommit(root, commit, other, work)` | Does something at another commit in the same clean copy |
| `Tools/list-entry-points.js`, `Tools/check-documents.js` | The names of everything users meet, and the comparison with the documents | Both read the code. There is no list to keep |

## Decisions where the specification is silent
- **Three checks:** `wz.links` and `wz.examples` if the profile has `documents`, `wz.entry-points` if it has `entryPoints`. Without the field one line says `not_run` and stops nothing. A command that is named but fails is `not_run` with exit 4, so a change cannot switch the check off by breaking it.
- **Old or new** is decided against the point where the branch left the target. The same fault counts as often as it was there before, its line does not matter, and it stays old if its document was moved. An example is old only if the same text fails in the same way at the old commit.
- **A path of the profile without a file** is an error in `wz profile --check`. In the final check it is a fault like a dead link, so an old one does not stop an unrelated change.
- **The mark** is a comment, because the usual code platforms hide it: `<!-- wz:run -->`, with `exit=1` or `with="program {file}"`. Details: [marked examples](../reference/examples.md).
- **No shell for examples,** for the same reason as everywhere in `wz` (section 4.4). What needs one is a fault of the example.
- **For Wizzed itself every fault counts,** old or new. Any quoted word in capitals in the code counts as a code, unless the system gave it its name. So a new one is found without a list.
- **Wizzed's own `wizzed.json`** is a proposal until the owner merges it.

## Links: our own reader, not lychee
[lychee](https://github.com/lycheeverse/lychee) 0.24.2, released 1 May 2026, Apache-2.0. Windows 6.9 MB (program 18.8 MB), Linux 7.6 MB. Used with `--offline --include-fragments --root-dir`, for the repositories also `--index-files README.md,.`.

| Tried | Own reader | lychee |
|---|---|---|
| 48 planted cases (`test/link-cases.js`), Windows | 48 right | 47 right: accepts a file name in another case |
| The same, Linux | 48 right | 48 right |
| kubernetes/community, 26,835 links | 254 faults | 328, repeats counted |
| goldbergyoni/nodebestpractices, 8,665 links | 1,460 | 1,460 |
| rust-lang/rfcs, 8,660 links | 50 | 53 |

- **We looked at the kinds of differences, not at each one.** What only our reader reported was right as far as we looked, among it a picture whose name has another case, which lychee misses on Windows. What only lychee reported was the same fault in another spelling, a repeat, or a heading with Hindi vowel signs or a special space. There we think lychee is wrong; it was not checked on the platform itself.
- **The comparison showed five faults of our reader,** for example definitions that nothing uses. They are repaired and are now planted cases.
- **The planted cases were written by the hand that wrote the reader.** The three repositories weigh more.
- **For our own:** it reads any commit from Git without a second copy, finds the same on both systems, and needs no download. The Linux file of lychee that we tried does not start on Debian 12 (it needs a newer C library), and needs the certificates of the system even without network.
- **For lychee:** many people test it. If our reader proves wrong in use, lychee gets the same cases again.

## Examples: our own reader, not Runme
[Runme](https://github.com/runmedev/runme) 3.17.8, released 9 November 2026, Apache-2.0. Windows 16.1 MB (program 45.4 MB), Linux 15.6 MB. Each of the 30 planted cases (`test/example-cases.js`) was translated into its own form.

| | Own reader | Runme |
|---|---|---|
| As wanted, Windows | 30 of 30 | 13 of 30 |
| As wanted, Linux | 30 of 30 | 14 of 30 |
| Compares the output with the text | Yes | No, it runs the stated output as commands |
| A stated exit code other than 0 | Yes | No |
| Windows without a shell | Yes | It used the shell that Git brings; without one it was not tried. A command that failed in the middle of a block passed |
| A program that is missing | `not_run` | A failure like any other |

Some of the differences are our choices, not faults of Runme: a pipe, a variable, our own mark. These cases, too, come from the hand that wrote our reader.

**So WP1.14 brings no new engine.**

## Limits
- A command sees whether a link leads somewhere, an example works and a name is mentioned, never whether the text is right (R2-44) or can be followed (R3-48).
- Documents in other forms than Markdown and HTML are counted as not read. In HTML only links and anchors are read.
- Places in a page that a program makes, such as a website built from Markdown, are not known.
- Two headings of one name get the numbers that the common code platforms give. Other platforms can differ.
- An example that needs a person, a network or a password cannot carry the mark.
- `Tools/check-documents.js` puts the present files into the object store of Git, which Git later removes itself. It changes nothing else.
