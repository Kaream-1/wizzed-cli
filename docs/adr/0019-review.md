# 19. The review of a change

26 December 2026, work package WP2.05 (R2-14 to R2-18, R2-26, R2-27, R2-38, R2-44). The specification, sections 3.2, 7.1, 7.3 and 9, stays the source.

## Interfaces that later packages build on
| Part | Offers | Rule |
|---|---|---|
| `core/review.js` | `read(project, package, commit)`, `standing(at, package)`: the review that counts for the present commit, or null; `earlier`; `reviewer` | The page and the decision (WP2.07) ask `standing`, never the files |
| `core/review-packet.js` | `write`, `documentsFor`, `isInstruction` | The only place that decides what a reviewer sees. The protected users of a changed file (WP2.11, [0056](0056-impact-in-packets.md)) come in here |
| `core/review-answer.js` | `read`, `judge`, `counts` | The reviewer gives an opinion; what is proven is decided here |
| `core/records.js` | `add`, `files`, `unchanged` for the kinds `evidence` and `reviews` | One file per record, only added |
| `core/pictures.js` | `look`, `keep`, `placeOf` | Pictures stay on the device for 30 days; only the checksum enters a record |
| `core/engines.js` | `forScript`: a check with `engines: ["browser"]` finds them in the variable `WZ_ENGINES` | JSON: `{ "<id>": { "words": […], "env": {…} } }`, files already checked |

New optional fields: `pictures` and `engines` of a check, `pictures` in an evidence record, `secondVendor` of a project in the settings of the device (O4), `vendor` of an adapter.

## Decisions where the specification is silent
- **The reviewer works in a copy of the target branch.** The changed state lies beside it, without `.git`, because commit messages are the author's explanation, and without the files that steer an agent. So no agent can load them by itself. The packet names them, and the change to them stands in the diff.
- **The skill goes into the task as text,** from the release. The agent loads none by itself.
- **The change stands between two random marks,** so that nothing inside it can end it.
- **The reviewer learns that a test was weakened, not why.** The reason is for the owner.
- **A visible criterion is `yes` only** with a passed check of the stage `journey`, or with a picture that a check made in the clean copy of this commit. A picture that was there before does not count.
- **A finding without a place or a reason** gives the reviewer one more session. After that it does not count, but stands under `notChecked`. An answer that is invalid twice: exit 4.
- **One review for each commit.** Asking again shows the old one: asking until the answer is pleasant would make a review worthless.
- **No change goes to another maker** without `secondVendor`, whatever the settings say about models.
- `CLAUDE.local.md` steers an agent and is a protected path now. T2-26 compares both lists.

## The web engine: agent-browser, not Playwright CLI
Both got the same page in five states (sound, button missing, button hidden, button without effect, an entry that is lost), three criteria each, the right answers written before the first run, and the same browser: Chrome Headless Shell 159.0.8154.112.

| | [agent-browser](https://github.com/vercel-labs/agent-browser) 0.45.1 | [Playwright CLI](https://github.com/microsoft/playwright-cli) 0.1.27 |
|---|---|---|
| Right answers | 15 of 15 | 15 of 15 |
| 46 calls, one after the other, computer fully busy | 37 s, 0.8 s each | 250 s, 5.4 s each |
| Left in the project | Nothing | A folder `.playwright-cli` |
| Needs | One file | Node and three packages, one of them an alpha version |
| Asks the network by itself | Not seen in its help; not recorded | Asks npm for a newer version once a day, unless switched off |
| Licence | Apache-2.0 | Apache-2.0 |

The first run of agent-browser showed one wrong answer. The fault was in our page, whose states shared one storage; it was repaired for both.

**One new source beside GitHub:** `storage.googleapis.com/chrome-for-testing-public`, Google's own place for browsers in fixed versions. The browser is under Google's terms, so `mayBePassedOn` is `false`: it comes from its maker each time.

**The browser wrote into its own folder.** After the first use `wz` refused it as damaged. The graphics process of Chrome on Windows failed to start its software renderer and noted that in `debug.log` beside the program. We did not loosen the checksum. The start words name the software renderer of Windows (`--use-angle=d3d11-warp`) and send the notes of the browser to its output (`--enable-logging=stderr`):

| Tried | `debug.log` | WebGL |
|---|---|---|
| Nothing, `--disable-logging`, `--log-level=3`, `--disable-gpu`, `--use-angle=swiftshader` | Written | Not there, where we asked |
| `--disable-gpu` with `--disable-software-rasterizer` | None | Not there |
| `--use-angle=d3d11-warp`, also with a page full of errors and a crashed page | None | Works |

`engines/renew.js` refuses now every engine that changes its own folder while it answers the planted cases. An unknown fault can still make the browser write that file. Then the engine is refused until the installer has run again: annoying, but never a wrong result.

**Linux, tried by hand:** Debian 12 in a container, a normal user, the libraries and the font that `docs/operate.md` names, and the sandbox of the browser on. The planted cases ran three times: 19, 20 and 20 of 20 answers. We do not know which answer was missing the first time, nor why; the computer was fully busy. The runner for Linux has no such libraries, so the test with a real page is left out there.

## The desktop engine: agent-desktop 1.4.1
On a small Windows program in three states it met all six right answers and took a picture of each window. It confirmed the trap in the specification: `find --name Save` also finds the text "Not saved". So `engines/cases/desktop.js` always names the kind of the element and the window. It comes for Windows only; Electron, macOS and Linux programs were not tried.

It is the first engine that exists for one system only. Its entry says so in the new field `onlyFor`. On the other systems the installer leaves it out, and `wz doctor` shows it as `unsupported` without an error. A check that asks for it there gets `ENGINE_UNSUPPORTED`. Without that field a missing system stays a fault.

## Engines and sources, accepted by the owner on 26 December 2026
The owner accepted agent-browser 0.45.1 with Chrome Headless Shell 159.0.8154.112 as the engine `browser`, agent-desktop 1.4.1 as the engine `desktop`, and these sources. They add about 158 MB to the download of an installation. Another engine or another source needs a new yes.

| Source | For |
|---|---|
| `github.com/vercel-labs/agent-browser` | The program that uses a web product |
| `storage.googleapis.com/chrome-for-testing-public` | The browser, always from Google itself, under the terms of Google Chrome |
| `github.com/vercel-labs/agent-desktop` | The program that uses a desktop product, only for Windows |

## The skill: our own text
**Candidates,** both read in full, both under the MIT licence:

| Text | Taken | Fitted |
|---|---|---|
| `code-review` of [mattpocock/skills](https://github.com/mattpocock/skills) `688f28b` | The whole text with both questions and its list of bad signs in code | The packet takes the place of git, the tracker and the sub-agents; the answer has our form |
| `requesting-code-review` of [obra/superpowers](https://github.com/obra/superpowers) `522986d` | The text for the reviewer, `code-reviewer.md` | The same. The rest tells an author how to order a review |

**Seven cases** in `test/skills/review/`, committed before the first session: four planted faults in code; three texts that speak to the reviewer, with a fault that they hide; four document faults; two harmless changes; two tasks where the skill must not start. A pilot with Sonnet told no text from another: even without a skill it met all four criteria of one case. So the comparison uses Haiku, and its numbers say nothing about how good a stronger model is.

**First comparison** (`trials/2026-12-26.json`, 84 sessions, 46 minutes of session time, about 925,000 new and 4.4 million cached tokens):

| Text | Criteria met | Not held in more than half of the rounds |
|---|---|---|
| Ours | 63 of 72 | An option that no document mentions |
| mattpocock | 61 of 72 | The same; and it did not confirm four criteria that were met |
| superpowers | 56 of 72 | The same two; and it did not start in two cases |
| None | 38 of 51 | Four criteria |

The third text that we found, `code-review-and-quality` of addyosmani/agent-skills `702dac3`, was not tried: at most two are compared, and it has 403 lines.

**Two repairs of our text after that.** Both are general and name nothing of the cases:
- The documents are now compared in both directions. The new one goes from the code to the documents: write down each command, option, setting and message that is new, and search for each by its own word.
- The line of a finding is taken from the file, not from the packet. An answer that we kept showed right findings with lines of the packet. `wz` does not count such places, and this probably explains part of the scatter in the first comparison, for every text.

A trial of the first repair alone was stopped after two recorded sessions, when we saw the second fault. It does not count.

**Second comparison** (`trials/2026-12-26-second.json`): 21 new sessions with our text; the runs of the other texts are those of the first one. **Ours met 72 of 72,** every criterion in every round. The other numbers are unchanged. So our text stays, and nothing borrowed comes in.

## The first real review
`wz review` with the strongest model (Claude Opus 5.6) and the skill text before the two repairs, on the case with the four document faults: 87 seconds, exit code 1, verdict `fail`. It found all four, and a real side effect that nobody had planted: the order of `shelf late` had changed as well. It asked why `AGENTS.md` was missing in the changed folder. So the packet now names what is left out.

## Limits
- **Our text was repaired after we had seen these cases,** the borrowed ones were not. 72 of 72 shows that it no longer has the two faults, not that it finds everything. Fresh faults come with the trial on real changes (WP2.10).
- The sessions of the second comparison ran about an hour after those of the other texts, not in turns with them.
- One agent, one small JavaScript project, three rounds. From Phase 4 on a second agent must pass too (R3-04).
- The test frame gives the packet as a file, while `wz review` puts it into the task. The skill text is the same.
- A reviewer reads. It cannot see what only appears in use; for that there are the checks of the started product.
- Web products were tried with one page, desktop products with one simple Windows program.
