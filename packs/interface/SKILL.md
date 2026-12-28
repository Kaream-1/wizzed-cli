---
name: interface
description: Use when a change touches what people see and operate in a browser, such as pages, styles, texts of controls or translations, or when a component with an interface has no design file yet.
---
# Interface

The checks of this pack run by themselves with `wz check`. This text says what to do before them and with what they find.

## Before you build
1. Read the design file that `interface.json` names. Use its colours, type, spacing and corners by name. If a value is missing there, add it to the design file in the same change and say so; never write it only into the page.
2. Use the one component library that `component-library` names. If it lacks a part, build that part from the values of the design file. Do not add a second library.
3. A new page goes into `pages` of `interface.json`, in every language that the product has.

If there is no design file, ask the owner for the direction of the product first. Then write one in the form of `DESIGN.md`: head with `colors`, `typography`, `rounded`, `spacing`, `components` and `component-library` (a name, or `none`), below it the rules in words.

## While you build
- Use the element that already does it: `button` for an action, `a` for an address, `label` for a field. A `div` that waits for a click is reached by no keyboard.
- Never remove the frame around the focused element without another sign in its place.
- Everything has to fit on a screen of 320 pixels without moving sideways, and a control is at least 24 by 24 pixels.
- Whatever moves stands still under `prefers-reduced-motion: reduce`. Fading may stay.
- For distances and places use the logical properties, such as `margin-inline-start` and `inset-inline-end`, never `left` and `right`.
- In a right-to-left language set `dir="rtl"` and `lang` on the page. A signed number, a telephone number, code or a foreign name inside a sentence goes into `<bdi>`, numbers into `<bdi dir="ltr">`. Turn round arrows that show a direction, but no clock, tick or logo.
- Give buttons the width of their text. A translation is often half as long again.

## With a finding
- Repair the cause. An entry under `exceptions` in `interface.json` needs a reason that the owner would accept, and the review reads it.
- `not_run` with `interface/pages`: this component does not run in a browser. Say plainly that its screens were not checked.

## What stays for a reviewer or a person
The checks find a part of the faults and prove no conformance with WCAG 2.2. Look at this yourself, and name it in your report as judgement, not as proof:
- Does the text of a picture or a control say what it is for?
- Is the order sensible when somebody listens to the page?
- Is every message understandable without its colour?
- The lines that begin with `note: a person has to look`.
- States that no address opens: an open menu, an error, an empty list.
