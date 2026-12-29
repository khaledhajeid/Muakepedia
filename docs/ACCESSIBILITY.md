# Accessibility

Target: WCAG 2.2 AA on the public site (PRODUCT.md). Audited in P5-03 (December 2026).

## What was checked

The public pages, on a database holding an article with every block the editor has
(`tests/helpers/fullArticle.ts`): light, dark and both high-contrast themes at 1280px; 390px with
the largest text; 320px with normal and largest text. On top of axe (all WCAG 2.2 A/AA rules):
reading the code of each component, a keyboard walk of the article, and measured checks for what
axe cannot judge.

## Found and fixed

| Criterion    | What was wrong                                                                                                      | Now                                              |
| ------------ | ------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------ |
| 1.3.1        | Lists drawn without markers are not lists to VoiceOver in Safari                                                    | `role="list"` on each                            |
| 1.4.1        | Links in text told by a near colour and a 1.3:1 underline; citations by colour only                                 | Underline of at least 3:1 (`--link-rule`)        |
| 1.4.3        | Hints and column heads in the admin at 3.1:1                                                                        | 4.5:1 or better                                  |
| 1.4.10       | The A–Z index, and long words, pushed the page sideways at 320px with the largest text                              | Rows wrap, long words break                      |
| 2.1.1        | An equation wider than its column could not be scrolled from the keyboard in Safari                                 | A focus stop with a name, only when it overflows |
| 2.4.3, 4.1.3 | After sending a form, focus was lost and the thanks could go unread                                                 | The message takes the focus                      |
| 2.4.11       | In a leaf, a field could take focus under the sticky head                                                           | Scroll padding keeps it clear                    |
| 2.5.3        | The logo's spoken name left out the name it shows; numbered back-links said other digits                            | Names start with, or hold, what is shown         |
| 3.1.2        | English passages, sources and citations were read by an Arabic voice                                                | `lang="en"` beside `dir="ltr"`                   |
| 3.3.2        | Nothing told sighted readers that every field is required                                                           | A line at the head of the form                   |
| 4.1.2        | Links nested inside the search suggestions' options; repeated ids in the search facets; a name on a plain paragraph | One control per option; unique ids; removed      |

Also: the tree filter announces only the number of matches rather than the whole list at every
letter, tables are named by their title, a focused field's baseline is thicker and survives Windows
high contrast, and the video field asks editors for a video with captions (1.2.2).

## How it stays so

- `expectNoA11yViolations` (`tests/helpers/a11y.ts`) runs axe and the measured checks for reflow,
  unmarked lists, spoken names, links in text and unmarked Latin passages. Every browser test that
  opens a public page can call it.
- `tests/e2e/accessibility.e2e.spec.ts` runs it over the full article and its neighbours in every
  display setting and with each leaf open, and walks the keyboard paths.
- Editors answer for what no test can: alternative text that says what the picture shows, videos
  with captions, headings that follow the outline.

## Known limits

- **Admin.** None of our own components fails axe on the screens scanned (login, dashboard, six
  lists, the reference form, every tab of an article). Payload's own interface does: icon buttons
  and list checkboxes without names, select arrows hidden yet focusable, targets under 24px. These
  are Payload's to fix; look again at each upgrade.
- **Embedded players and Turnstile** are other companies' pages; only their frame's title is ours.
- **Language of Latin passages** is given as English. A French or German source is read by an
  English voice.

## Screen-reader round (by a person, in Arabic)

Automated tests cannot hear a page. Run this with VoiceOver in Safari, before launch and after any
large change to the article page. Turn VoiceOver on and off with `⌘ F5`; its key `VO` is
`Control ⌥`. An Arabic voice is needed: System Settings › Accessibility › VoiceOver › Speech.
In Safari `Tab` skips links unless Settings › Advanced › «Press Tab to highlight each item» is on;
`⌥ Tab` reaches them either way.

| #   | Do                                       | Expect                                                                                      |
| --- | ---------------------------------------- | ------------------------------------------------------------------------------------------- |
| 1   | Open the article and press `Tab` once    | «انتقل إلى المحتوى»                                                                         |
| 2   | `VO U`, then the arrows to «Headings»    | The title, then الموجز and the sections in order                                            |
| 3   | `VO A` from the summary                  | Arabic read in an Arabic voice, no codes or symbols spelled out                             |
| 4   | `Tab` to `(Blankenship, 2021)`, `Return` | An English voice for the name; «المرجع» opens and is read; `Escape` returns to the citation |
| 5   | `Tab` to `[1]`, `Return`, then `Escape`  | «الهامش 1», then the note's text; back on `[1]`                                             |
| 6   | Move into the table with `VO` arrows     | Its title, and each cell with its column's head                                             |
| 7   | Move onto an equation                    | Read as mathematics, once, not twice                                                        |
| 8   | Open «اقترح تعديلًا», send it empty       | Focus on «الاسم», read as invalid with «هذا الحقل مطلوب»                                    |
| 9   | Search field: type `الضوئي`, then `↓`    | The number of suggestions, then each suggestion                                             |
| 10  | Move through the tree page's list        | «list», the number of items, each branch as open or closed                                  |

Record of rounds:

| Date       | Who                                                                      | System                      | Result                                                                                                |
| ---------- | ------------------------------------------------------------------------ | --------------------------- | ----------------------------------------------------------------------------------------------------- |
| 2026-12-30 | VoiceOver driven by a script, its spoken text read back; nobody listened | macOS 26.5.2, Safari 26.5.2 | Three faults, fixed (below); then all ten steps as expected. The voices in steps 3, 4 and 7: next row |
| 2026-12-30 | The owner, listening to the voices (steps 3, 4 and 7)                    | macOS 26.5.2, Safari 26.5.2 | All fine                                                                                              |

Faults of the round of 2026-12-30:

- The skip link moved the address but not VoiceOver's cursor: `<main>` now takes the focus.
- A note opened after a citation was read as the citation's emptied leaf, and `Escape` lost the
  place: the leaf is a new element after each closing (`Glosses.tsx`).
- `Escape` did not close a form's leaf from its text area in Safari: `Leaf.tsx` handles the key.
