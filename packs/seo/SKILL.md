---
name: seo
description: Use when a change touches the pages of a website, their titles, addresses, languages, robots file or sitemap, when a site or a test copy must not be found, or when such a component has no seo.json yet.
---
# Found, or hidden

The checks of this pack run by themselves with `wz check --final`. `found` looks at the started website as a search engine meets it, `hidden` tries to reach what nobody may find. This text says what to do before them and with what they find.

## Before you build
1. Read `seo.json` of the component. If there is none, write it: how the site starts as the public will see it, its public `address`, and the `pages` from which all others can be reached, one for each language.
2. Ask the owner what must not be found: an internal part, a copy for tests, a whole internal system. Write it under `closed` and `copy`. Never guess that something is public.
3. Let `site` start with the settings of the real site, and `copy` with those of the copy. A check of the wrong settings proves nothing.

## A page that has to be found
- It answers with 200 at one address, and its `canonical` names exactly this address in full.
- It has a title and a description that say what is on this page and on no other.
- Its main text stands in the page that the server delivers. Scripts may add to it, not bring it.
- Its structured data are JSON-LD in the words of schema.org and say what the page shows. Never write a rating, a price or a date that is not there.
- With several languages, each version names itself and all others with `hreflang`, and the others point back.
- It stands in the sitemap, and neither `noindex` nor the robots file closes it.

## What must not be found
- Put a sign-in or a limit of the network in front of it. Add `noindex` as the second line, also on the page where somebody signs in.
- A line in the robots file protects nothing. It even tells everybody that the address exists, and it keeps a search engine from seeing the `noindex`.
- Close the copy for tests as a whole, and take its settings out before the release: a `noindex` that is left over hides the real site.

## With a finding
- Repair the cause in the template or in the settings, not page by page.
- A public page that need not be found, such as a cart, can keep its `noindex`: an entry under `exceptions` in `seo.json` needs the words of the finding and a reason, for example `{ "check": "found", "finding": "/cart: is closed to search", "reason": "…" }`.
- "is open to everybody": if only the shell of a program is delivered and every piece of data asks for a sign-in, say so as the reason, after you have tried it.
- `not_run` with `seo/site`: nobody looked at the site. Say so plainly.

## What stays for a person
- whether a title and a text are good, true and worth finding;
- whether the limit of the network that `network` names is really in force;
- the site that is already online: only the one that starts on this computer is asked;
- the place in the results. Promise none, and give no score.
