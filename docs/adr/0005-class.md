# 5. The class of a change

25 December 2026, work package WP1.06. The specification stays the source.

`core/class.js` offers `classify(profile, paths)` → `{ class, reasons: [{ class, rule, paths }] }`. Every rule that applies is named. `wz check`, `--final` and `--status` show the class; for the last two it decides which checks are required.

## Rules added by later packages
New dependency (R2-12) and weakened tests (R2-13, both WP1.07), copied components (WP1.09), packs (Phase 6). They add a reason before the step for unknown facts, so that this step stays the last. The security pass of R2-34 is R2-28 in Phase 2 and reads this class.

## Decisions where the specification is silent
- **`schema/defaults.json` holds only what is beyond doubt in every project:** the profile, `.wizzed/**`, the instruction files and settings of known agents, and the usual places of CI. A project can never remove a default. Migrations, access rules, money and infrastructure therefore stay in the profile, because a folder with such a name can be harmless elsewhere.
- **The names of the instruction files stand there** until the adapters name them (Phase 2).
- **An empty list in `factPaths`** is the same as none: the fact concerns the whole project.
- **Facts that a project adds** count like the others.
- **`rules.stricter` cannot be applied by code.** These are texts; the reviewer reads them (Phase 2).

## Limits
- Patterns are case-sensitive (section 4.5). On Windows an agent may also read `claude.md`, which no default covers.
- **On one device, who can write into `.git` can also move the branch that `wz` takes the profile from.** `wz` always shows which one it used. Certain is only the run in CI, whose result counts more (R2-23, WP1.08).
