# The sample application of the packs

`clean/` is Shelf, a small library in English and Arabic, without any dependency: `node server.js 8080`. All packs that ship with Wizzed share it. It is meant to be free of every fault that a pack looks for.

`faults.js` lists the planted faults. Each one is a small change to a file of `clean/`, names its requirement, and says which check has to find it and with which words. `sample(folder, ids)` writes the application with these faults into a folder.

**Two planted cases were changed after the first run, because they were no faults.** The checks were not touched for them, and the mark stayed. `small-target`: links of 14 pixels height that stood side by side with room between them, which the exception for spacing in WCAG 2.5.8 allows; now they stand below each other, 4 pixels apart. `long-text-cut-off`: the text ran only into the padding of the button; now the button is so narrow that the Arabic text is cut and the English one is not.

**Some faults hide each other** when they stand in one application: a keyboard trap ends the walk before the next button, a broken design file stops the comparison with it, and a button that became a `div` has no padding any more, so a long text fits again. `test/interface-pack.test.js` puts such faults apart.

A later pack adds its own faults to the list and whatever the application still lacks for them, such as a database. It keeps the clean application clean for the packs before it: their tests run on the same files.

**The mark is fixed before the first run** and stands in the test of the pack: every planted fault is found by its check, and the clean application stays quiet.

| Pack | Mark, and the day it was fixed |
|---|---|
| `interface` | 28 of 28 planted faults, nothing on the clean application. 27 December 2026, before any check of the pack was written |
| `data` | 4 of 4 planted faults, each alone, and nothing on the harmless change `column-added`. 31 December 2026 |
| `api` | 3 of 3 planted faults, and nothing on the harmless change `field-added` and the clean application. 31 December 2026, with the real engines |
| `security` | 5 of 5 planted weaknesses in the own code, and nothing on the clean application. 1 January 2027, before the first run on this application |
| `security`, the running product | 14 of 14 planted weaknesses, 5 from outside and 9 with an attack or a second account, each alone, and nothing on the clean application. 2 January 2027, before the first run |
| `seo` | 10 of 10 planted faults that keep a page from being found, 3 of 3 that leave open what must not be found, and nothing on the clean application, whose desk and test copy are closed. 1 January 2027, before any check of the pack was written |
