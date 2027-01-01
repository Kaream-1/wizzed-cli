# 59. The SEO pack: found, or hidden

1 January 2027, work package WP6.17 (R6-31, R6-32).

## Interfaces that later packages build on
| Part | Offers | Rule |
|---|---|---|
| `packs/seo/site.js` | `siteAt(local, home)`: a started site that is asked like a search engine does · `read`: the facts of delivered pages · `robotsOf`, `sitemapOf` | The later checks of the pack (R6-63 to R6-69) use it and write no second reader |
| `packs/seo/robots.js` | `parse`, `blocks`: the robots file as RFC 9309 reads it | |
| `packs/seo/found.js` | `judge(site)`: all faults from the facts alone, without a browser | |
| `packs/seo/settings.js` | `read(folder, traits)` of `seo.json` | The only reader. `core/` does not know this file |
| `isPages`, `PAGES` in `packs/common/settings.js` | The field that says where a site comes from | The same in `interface.json` and `seo.json` |
| `test/seo-site.js` | `looked(t, check, { pages })`: a small site from a list, looked at by the pack | |

## Decisions where the specification is silent
- **The file is called `seo.json`.** `search.json` belongs to the page table of R6-63.
- **No new engine.** The browser that Wizzed already brings reads the delivered page, so nobody has to write a reader for HTML, and it also opens the page to see what scripts change.
- **The public pages are found, not listed by hand.** The walk begins at the named pages and goes through sitemap, links and language versions, so a forgotten page is seen. It ends after 300 pages and says how many are left.
- **A closed page is a fault until somebody says why.** Nobody can tell from outside whether a `noindex` was forgotten. A cart or a result list gets an exception with a reason.
- **Every public page needs structured data,** as the requirement says. An entry of the type `WebPage` is enough. What is checked is the form, the words of schema.org, and what Google needs for seven types. Whether the data say the truth is R6-64.
- **Half of the visible main text has to be in the delivered page.** Below that it is a fault; between half and nine tenths it is a note.
- **Equal titles count within one language.** A name can be the same in two.
- **Lengths of titles and texts are not checked.** Google names none, and a number would become an aim.
- **Hidden means that somebody without a sign-in is refused** or led to the page for it. `noindex` and the robots file are named for what they are, never counted as protection.
- **A limit of the network cannot be seen from this computer.** The project names the file that sets it; the check then asks for `noindex` and leaves a note for a person.
- **The copy for tests is started and asked as a whole,** with its own settings.
- **The sign-in page is known also with an addition** such as `?next=/desk/`, if the closed address leads there. A link to it from a public page is not followed, because it is to carry `noindex`.
- **A closed address that answers 404 gets a note.** That can hide it, or its address is mistyped and nobody looked at the real one.
- **Each address has one spelling inside of the pack,** with other letters as `%XX`, so that an Arabic address in `seo.json` equals the one in a link.
- **Loading speed is not measured here.** It belongs to R6-05 (WP6.14), and each run says so. It also says that no place in the results is promised.

## Measured
The mark stood in `test/sample-app/README.md` before the first check existed: 13 planted faults, and nothing on the clean application. All 13 were found at the first run, and no check was changed for one. A second reading of the code then found five gaps that no planted fault had shown, such as a sign-in page with an addition that counted as open; each was repaired and has its test.

The checks of one page in [claude-seo](https://github.com/AgriciDaniel/claude-seo) (`page_checks.py`, MIT, commit `63e1a59`) got the same delivered pages, in a container without network:

| Planted fault | Ours | claude-seo |
|---|---|---|
| No description, broken structured data, canonical address of another page, `noindex` left over | 4 of 4 | 4 of 4 |
| Main text only by a script | yes | only that a heading is missing |
| One title for all, sitemap that forgets, robots file against sitemap, language versions one way | 4 of 4 | none: it looks at one page at a time |
| Page that is gone | yes | not the answer 404, only what the error page lacks |
| Copy open, copy with only a robots block, closed page in the sitemap | 3 of 3 | none |
| Remarks on the clean application | none | 25, such as short titles and missing tags for social networks |

**So own code stays, and claude-seo is left out.** The cases are ours. Its other checks, such as those for pictures and for words in links, were not compared, and its text for sitemaps and languages needs a model. Nothing was taken from it.

## Found on the way, in the shared parts
- **The browser stays open for at least four seconds** (`packs/interface/browser.js`). On Windows, Chrome writes a warning into `debug.log` in its own folder if it is closed while it still starts, and `wz` then refuses it as damaged ([record 19](0019-review.md)). `hidden` is the first check that is quick enough for that. Measured on Windows Server 2025: the file was there after 31 of 48 quick closes, and after 0 of 48 with the four seconds.
- **A port that no browser opens is not used** (`packs/common/product.js`). Some computers give out ports such as 6665 as free ones; the started product then seemed to give no answer.

## Limits
- Only the site that starts on this computer is asked. Whether the one online has the same settings is a question for delivery (Phase 8).
- A page that no link, no sitemap and no list names is not found.
- Structured data in other forms than JSON-LD are named and not checked.
- Text inside of a web component (shadow DOM) is not compared.
- Of a closed part only the named addresses are asked, and those in the sitemap are named.
- A program whose shell is open and whose data ask for a sign-in looks open. It needs an exception with a reason.
- The checks were tried on one sample application and a few small sites. How many false alarms they give on a real website, the first project with one will show.
