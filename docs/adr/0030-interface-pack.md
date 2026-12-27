# 30. The interface pack and the sample application

28 December 2026, work package WP6.13 (R6-04, R6-23, R6-24, R6-30). The specification of Phase 6, sections 2 and 14, stays the source.

## Interfaces that later packages build on
| Part | Offers | Rule |
|---|---|---|
| `test/sample-app/` | One small application in English and Arabic, and `faults.js` with planted faults: `sample(folder, ids)` writes it with these faults | All packs that ship with Wizzed share it. A pack adds its faults before its checks exist, and keeps the clean application clean for the others |
| `test/interface-project.js` | `laid(t)` runs a check of the pack on the application with the real engines, `missed(ids, text)` names what was not found | |
| `packs/interface/browser.js` | `withPages(folder, settings, work)`: starts the product or serves finished pages, and gives `ask(commands)` for the browser | The later checks of the interface (R6-43 to R6-53) use it and start no browser of their own |
| `packs/interface/settings.js` | `read(folder)` of `interface.json` | The only reader. `core/` does not know this file |
| `packs.needsFor(entry, component)` in `core/packs.js` | The needs of a pack for one component | A probe with `{component}` has an answer, and a name, for each component |
| `wz:runtime` in `engines.command` | The program that runs `wz` at this moment, with the variables of the caller | For scripts of the project or of a pack. An engine never gets these variables |
| `{runtime}` as the first word of `start` in `engines.json` | An engine that is a script | It gets the environment of an engine: no keys, a home folder of its own |
| `{release}` in the other words of `start` | A starter that Wizzed brings itself | It lies in the release, not in the folder of the engine |

## Decisions where the specification is silent
- **axe-core comes with agent-browser.** The specification names axe-core through Playwright. WP2.05 chose agent-browser, and version 0.45.1 carries axe-core 4.12.1. A second browser tool would bring nothing.
- **The project describes itself in `interface.json`**, in the folder of the component. The profile stays free of fields that only one pack needs.
- **The component library stands in the head of the design file**, as `component-library`. So there is one file to read for whoever builds a screen. `none` is an answer, a missing line is a fault.
- **Values are compared on the open page, not in the source.** What counts is what a person sees. A colour that a script sets is found, and no parser for each kind of source is needed.
- **Mirroring:** the same page is laid out once more from left to right. What stays in its place was never mirrored. What stands in the middle may stay.
- **Mixed directions:** the place of each letter on the screen decides, not a rule about the text. A plain `12%` in Arabic is right and is not reported; signed numbers, telephone numbers and foreign names are looked at.
- **A browser that does not start is started again**, at most twice. On a busy computer Chrome sometimes needs more than the 30 seconds that agent-browser gives it. Nothing was opened then, so nothing is repeated that already ran. Every other failure counts at once.
- **No window on Windows.** agent-browser leaves its work to a helper without a console, so Windows gives Chrome a new one, and it appears on the screen. Version 0.45.1 is the newest and has no setting for it. `engines/without-window.js` starts that helper first, with a console that nobody sees and that Chrome inherits. `test/no-window.test.js` looks at the list of windows meanwhile, also with three at once. If a later version does this itself, the starter goes away.
- **An exception needs a reason** and becomes a note in the output, so the review reads it. One that fits nothing any more is named.
- **A component outside the browser is not left out silently.** The three checks with pages are `not_run` with `missing_need: interface/pages/<component>`.
- **Every run of `accessibility` says that it proves no conformance**, also when it finds nothing.

## The mark, and two cases that were no faults
The mark stood in `test/sample-app/README.md` before the first check existed: all 28 planted faults found, and nothing on the clean application. Three were missed at first. No check was made looser or changed for them.

| Case | What was wrong | Now |
|---|---|---|
| `small-target` | The case. The links were low, but stood side by side with room between them. The exception for spacing in WCAG 2.5.8 allows that, and axe-core was right | They stand below each other, 4 pixels apart |
| `long-text-cut-off` | The case. The Arabic text is 75.6 pixels wide and the box was 96: the text ran only into the padding | The box is 76 pixels wide. The English text fits, the Arabic one is cut |
| `focus-not-seen` | Nothing. A keyboard trap in the same application ended the walk before the button | The two stand apart |

Through `wz check --final`, in one project with four components: 28 of 28 found, the clean component passed all five checks.

## Compared with three rivals
28 December 2026, for R6-24: the eleven planted cases and the clean application, two pages each, in a container without network. A fault counts as named if the answer names it and the answer on the clean application does not.

| Planted fault | Our checks | [Impeccable](https://github.com/pbakaus/impeccable), engine 0.1.56 | [Hallmark](https://github.com/Nutlope/hallmark), `sloplint` | [Taste Skill](https://github.com/Leonxlnx/taste-skill), `motion-lint` and `consistency` |
|---|---|---|---|---|
| Foreign colour | yes | yes, as advice | yes | no |
| Foreign font | yes | yes | yes | no |
| Foreign font size | yes | yes, as advice | no | no |
| Foreign corner | yes | yes, as advice | no | no |
| Foreign distance | yes | no | yes | no |
| Colour set by a script | yes | only its weak contrast | only its weak contrast | only its weak contrast |
| Second component library in `package.json` | yes | no | no | no |
| Second library from an address | yes | no | only that it did not load | only that it did not load |
| Endless animation, although less motion is asked for | yes | no | no | only that it never ends |
| Movement by a script, the same | yes | no | no | yes |
| Movement under the pointer, the same | yes | no | no | no |
| **Named** | **11** | **4** | **3** | **1** |
| On the clean application | nothing | nothing | 13 remarks on the files, 9 on the pages | 30 faults and 19 warnings in its quick mode |

- **Our own checks stay.** No rival names a fault that they miss, and none has a rule for a second component library.
- **Impeccable is the best rival**, so it takes part in R6-51. It is the only one that reads `DESIGN.md`, and it is quiet on the clean application.
- **What this does not say.** The cases are ours, made for R6-24. Hallmark and Taste Skill check pages against house rules of their own, so a remark on the clean application is no error of theirs, only of no use for the question whether a page keeps to the design file of its project. How well the three help to design was not compared.
- Taste Skill ran in its quick mode on all cases, and in its full mode on the clean application and the three with movement, because the quick mode leaves out reduced motion.

## A tool for R6-30
The specification asked to look once more, because no good tool was known. On 28 December 2026 there are some, all made in the last three months:

| Tool | Covers | Why not |
|---|---|---|
| [rtl-arabic-toolkit](https://github.com/Bosaj/rtl-arabic-toolkit) 0.4.0 | Mirroring in a browser, icons, rules for the source | GitHub recognises no licence, 0 stars, needs Playwright. No translations and no text that is cut off |
| [rtlguard](https://github.com/mrzroot/rtlguard) | Overflow, cut-off boxes, mixed directions, made for Persian | GitHub recognises no licence, 0 stars, made in December, needs Playwright |
| [rtl-skill](https://github.com/Ifazawezk/rtl-skill), [rtl-lint](https://github.com/engjenanhelmy-dot/rtl-lint), [rtl-check](https://github.com/9bzero/rtl-check), [bidi-lens](https://github.com/Ha-ni12/bidi-lens) | By their short descriptions one or two of the four points each | 0 or 1 star, made in November and December, one of them without a licence |

Their descriptions were read; none was run. Our check finds all four planted faults and stays quiet on the clean application, so on these cases another tool could be equal and not better. Look again when one of them has users and a clear licence.

## Limits
- Not looked at: how something looks while the pointer is on it, states that no address opens, drawings inside `svg`, gradients, and styles from another address.
- Arrows that should turn round in a right-to-left language are not checked. The skill names them.
- A click that a framework listens for higher up is found only by the pointer of the element.
- The walk with the keyboard ends after 150 steps, and says so.
- The text of `SKILL.md` was not tried in sessions with and without it. `Tools/check-skills.js` looks only at `skills/`. The trial of the skills for the interface is R6-51.
- The checks were tried on one sample application. How many false alarms they give on a real product, the first project with an interface will show.
- On Windows a program that has just ended can keep its file for half a minute while a virus scanner still looks at it. The tests wait for that; `wz` itself deletes no engine after a check.
