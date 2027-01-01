---
name: Muakepedia
description: An Arabic scientific encyclopedia set like a modern critical edition — quiet text, rubricated headings, visible apparatus.
colors:
  paper: '#f8f9fa'
  ink: '#1e1e24'
  ink-muted: '#55555f'
  rubric: '#5c1d3a'
  rubric-hover: '#7a284e'
  rule: '#e8d5dd'
  rule-strong: '#1e1e24'
  paper-night: '#1e1e24'
  ink-night: '#fbf5f7'
  ink-muted-night: '#a9a3ac'
  rubric-night: '#d2a6b6'
  rubric-night-hover: '#e8c8d4'
  rule-night: '#3a3440'
  rule-strong-night: '#fbf5f7'
typography:
  display:
    fontFamily: "Amiri, 'Noto Naskh Arabic', serif"
    fontSize: 'clamp(2.5rem, 7vw, 4.75rem)'
    fontWeight: 700
    lineHeight: 1.35
  headline:
    fontFamily: "Amiri, 'Noto Naskh Arabic', serif"
    fontSize: '2.25rem'
    fontWeight: 700
    lineHeight: 1.11
  title:
    fontFamily: "Amiri, 'Noto Naskh Arabic', serif"
    fontSize: '1.875rem'
    fontWeight: 700
    lineHeight: 1.2
  lead:
    fontFamily: "Amiri, 'Noto Naskh Arabic', serif"
    fontSize: '1.25rem'
    fontWeight: 400
    lineHeight: 2
  body:
    fontFamily: "Amiri, 'Noto Naskh Arabic', serif"
    fontSize: '1.1875rem'
    fontWeight: 400
    lineHeight: 1.95
    fontFeature: "'kern', 'liga', 'calt'"
  label:
    fontFamily: "'Noto Sans Arabic', system-ui, sans-serif"
    fontSize: '0.875rem'
    fontWeight: 400
    lineHeight: 1.43
  code:
    fontFamily: "'Noto Sans Arabic', system-ui, sans-serif"
    fontSize: '0.75rem'
    fontWeight: 400
    letterSpacing: '0.08em'
    fontFeature: "'tnum'"
rounded:
  none: '0px'
spacing:
  gutter-mobile: '1.25rem'
  gutter: '2rem'
  stack-sm: '1.5rem'
  stack-md: '2.5rem'
  stack-lg: '3rem'
  section: '4rem'
  section-wide: '6rem'
  measure: '40rem'
  page: '72rem'
components:
  link:
    textColor: '{colors.rubric}'
  link-hover:
    textColor: '{colors.rubric-hover}'
  search-field:
    textColor: '{colors.ink}'
    typography: '{typography.lead}'
    rounded: '{rounded.none}'
    width: '{spacing.measure}'
  search-submit:
    textColor: '{colors.rubric}'
    typography: '{typography.label}'
    rounded: '{rounded.none}'
    height: '44px'
  search-submit-hover:
    textColor: '{colors.rubric-hover}'
  icon-button:
    textColor: '{colors.ink-muted}'
    rounded: '{rounded.none}'
    size: '44px'
  icon-button-hover:
    textColor: '{colors.rubric}'
  apparatus-row:
    textColor: '{colors.ink}'
    typography: '{typography.lead}'
    padding: '16px 0'
  provenance-strip:
    textColor: '{colors.ink-muted}'
    typography: '{typography.label}'
    padding: '8px 0'
    width: '{spacing.measure}'
---

# Design System: Muakepedia

> **Being replaced (P6-08, 2027-01-02).** The owner chose a new identity, «Gates»: the logo's arch as a shape, a colour and a drawing for each of the seven fields, Alexandria headings and IBM Plex Sans Arabic text (`src/brand/gates.ts`). The admin already uses it. What follows describes the public pages that have not moved yet; do not extend it to new ones.

## Overview

**Creative North Star: "The Critical Edition Apparatus"**

Every page is set like a modern Arabic critical edition (كتاب محقَّق): a quiet Naskh text block on pale paper, headings rubricated in brand maroon, and the apparatus — codes, sources, provenance, structure — shown plainly beneath a hairline. Authority comes from typesetting discipline, not from decoration. The page is a printed leaf, not an application surface.

Density is low and the rhythm is vertical: centered title blocks, generous section spacing, rows separated by hairlines rather than boxes. There are no cards, no shadows, no rounded tiles and no ornament; the only marks on the page are type, two weights of rule, the brand mark, and thin-stroke line icons. The system refuses the sidebar-plus-infobox wiki and the card-grid portal, and equally refuses ornamental heritage (arabesque, faux-manuscript texture), startup gloss (gradients, glass) and grey institutional stiffness.

The world ships with two reading themes, light (slate paper, charcoal ink) and dark (charcoal paper, soft rose-white ink). Every component uses semantic tokens (`paper`, `ink`, `rubric`, `rule`) that resolve per theme; raw brand hex never appears in components.

**Key Characteristics:**

- Amiri (Naskh) for text and display; Noto Sans Arabic only for small apparatus labels and Latin runs.
- Maroon is a rubric, not a fill: titles, headings, links, the search action.
- Structure is drawn with rules: pink-grey hairlines for separation, full-ink rules for the masthead and the apparatus opening.
- Square everything: zero radius, no elevation.
- RTL-first, logical properties throughout; Latin runs are marked `lang="en" dir="ltr"`.

## Colors

A two-ink palette on paper: charcoal for text, maroon for rubrication, and a pink-grey hairline drawn from the brand border colour.

### Primary

- **Rubric Maroon** (`rubric`): the brand maroon, used as a rubric only — the site title, section headings, link text, the search submit label, focus outlines, caret and form accent. Never a background fill.
- **Rubric Maroon, Lit** (`rubric-hover`): the brand light maroon; the hover state of every rubricated interactive element.
- **Night Rubric Rose** (`rubric-night`): the dark-theme rubric, a low-chroma rose. Brand maroon fails contrast on charcoal, so the rubric shifts hue-family-true rather than staying literal.
- **Night Rubric Rose, Lit** (`rubric-night-hover`): its hover state.

### Neutral

- **Slate Paper** (`paper`): the light ground, the brand slate background. Also the light `theme-color`.
- **Charcoal Ink** (`ink`): body text and display text that is not rubricated; the brand charcoal.
- **Muted Ink** (`ink-muted`): apparatus text — provenance, codes, Latin name, notes, footer, idle icons, placeholders.
- **Rose Hairline** (`rule`): the brand border colour; every separating hairline, light-theme text selection, the scrollbar thumb.
- **Full-Ink Rule** (`rule-strong`): equal to ink. Reserved for structural rules: under the masthead, the short apparatus rule, the search field baseline.
- **Charcoal Paper** (`paper-night`), **Soft Rose-White Ink** (`ink-night`, the brand soft tint), **Night Muted Ink** (`ink-muted-night`), **Night Hairline** (`rule-night`), **Night Full-Ink Rule** (`rule-strong-night`): the dark theme's counterparts. Dark-theme selection is brand maroon with rose-white ink.

The brand dark maroon (#421429) is binding but not yet used anywhere in the build; keep it in reserve rather than inventing a role for it.

### Named Rules

**The Rubric-Only Rule.** Maroon colours text and lines, never surfaces. If a maroon area larger than a stroke or a glyph appears, it is off-system.

**The Semantic-Token Rule.** Components reference `paper`, `ink`, `ink-muted`, `rubric`, `rubric-hover`, `rule`, `rule-strong` only. Theme switching happens at the token layer (`:root`, `prefers-color-scheme`, `data-theme`), never per component.

## Typography

**Display Font:** Amiri (with Noto Naskh Arabic, serif)
**Body Font:** Amiri (with Noto Naskh Arabic, serif)
**Label Font:** Noto Sans Arabic (with system-ui, sans-serif)

**Character:** A book Naskh carries everything that is read — title, headings, body, list entries — at 400 and 700 only. A plain Arabic sans is the apparatus voice: small, muted, for labels, codes and provenance, the way a critical edition sets its sigla and notes apart from the text.

### Hierarchy

- **Display** (700, clamp(2.5rem, 7vw, 4.75rem), 1.35): the site name on the home title block, in rubric, centered. One per page.
- **Headline** (700, 2.25rem, ~1.1): page titles on inner pages (search), rubric, centered.
- **Title** (700, 1.875rem, 1.2): section headings, rubric, start-aligned, opened by the apparatus rule.
- **Lead** (400, 1.25rem, 2): statement of purpose, apparatus-list entries, the search input.
- **Body** (400, 1.1875rem ≈ 19px, 1.95; kern, liga, calt): base reading size set on `body`. Reading blocks are capped at the 40rem measure (~66 Arabic characters).
- **Label** (Noto Sans Arabic 400, 0.875rem): provenance strip, section notes, footer, the search submit, the skip link.
- **Code** (Noto Sans 400, 0.75rem, 0.08em tracking, tabular figures): classification codes (MAK-xxx), always `lang="en" dir="ltr"`, muted. The Latin wordmark under the display title uses the same tracked treatment at 1rem.

### Named Rules

**The Two-Voices Rule.** Amiri is the text; Noto Sans Arabic is the apparatus. Never set running text or headings in the sans, and never set codes, provenance or labels in Amiri.

**The Latin-Run Rule.** Any Latin run (codes, English names, binomials) is wrapped with `lang="en" dir="ltr"`; the base stylesheet sets it in the label face automatically.

**The Codes-Carry-Identity Rule.** In apparatus lists, the immutable classification code identifies an entry; do not add ordinal numerals to lists that already carry codes. Arabic-Indic digits are used for numerals that appear in Arabic text (e.g. "الإصدار ٠٫١").

## Layout

A single centered column system. The page container is 72rem (`page`) with a 1.25rem gutter on phones and 2rem from 640px up. Reading content — statement of purpose, provenance strip, search field, inner-page text — is capped at the 40rem measure (`measure`) and centered. The home's apparatus section sits in a wider 56rem block.

Title blocks are centered with large vertical air (4rem top on phones, 6rem from 640px; 3.5–5rem below). Within a title block, elements stack at 1.5rem, the search field drops 3rem. Section headings and their notes sit on a shared baseline, start- and end-aligned, wrapping on narrow screens. The apparatus list is one column on phones and two columns from 640px, filled column-first (grid-flow column, 4 rows) with a 3rem column gap, so reading order runs down the first column before the second. The footer is separated by 6rem and a hairline.

The masthead is a thin bar: mark and rubricated name at the start, sections and icon actions pushed to the end with `margin-inline-start: auto`. Sections are listed only when their pages exist and have something on them.

**The Measure Rule.** No block of Arabic running text exceeds 40rem. Wider containers hold lists and structure, never prose.

### Article reading column

The article page inherits this world: the 40rem `measure` token, the Amiri body at 1.1875rem / 1.95 with kern/liga/calt, rubricated bold headings, the short full-ink apparatus rule (6rem wide, 1px, `rule-strong`) as the opener for notes and apparatus, and Latin runs in the label face via `lang="en" dir="ltr"`.

**Head (P3-05).** Centered in the measure, like the node page's title block: the breadcrumb trail through the tree (tree › domain › … › the article's primary node, label face, `ink-muted`, line chevrons), the rubric title (clamp 2–2.75rem), the English title muted beneath, the byline, then the meta strip.

- **Byline:** «بقلم» and the names in the label face, `ink-muted`; a name with a public profile is a text button in `ink` with a dotted `rule-strong` underline (rubric on hover and while open) that opens the author's card. Names without a profile stay text; names do not link until author pages exist.
- **Author card:** the one summoned leaf (see the Printed-Leaf Rule): opens after a 300ms rest of the pointer, or on click or Enter, stays while the pointer is on it, closes with Escape (focus back on the name) or when focus leaves. Below the byline line, the measure wide: the name in rubric Amiri bold 1.125rem, the English name and title/affiliation in muted label, a hairline, the bio in Amiri 1rem, the ORCID as a Latin run linking to orcid.org.
- **Meta strip:** the provenance strip's form (hairlines above and below, centered, wrapping): pairs of a muted 0.75rem term and its value: code (tracked Latin code style), level, version (rubric bold link to the fixed, citable version), publication date, last review (only when on another day), the review passed (rubric bold; «دون مراجعة مكتملة» for one published by exception without a complete review, Doc 2 §15.1; «due for review» muted once the periodic date has passed), reading time. Dates and numbers in Arabic-Indic digits. A fact shows only when true of the article.

**Action bar (P3-06).** Under the meta strip, centered: text-plus-icon buttons in the label face (0.9375rem, `rubric`, hover `rubric-hover`, 44px tall, no fill or border), like the search submit: «استشهد», «شارك», «العرض», «اطبع أو احفظ PDF» (P3-11), and «اقترح تعديلًا» once its endpoint exists (P4-01; until then the button is absent, never disabled). Cite shows only for an article with a version, since a citation points at the fixed version's address. Share opens the device's share sheet where there is one; otherwise it copies the article's address and the button reads «تم نسخ رابط المقالة» for a moment.

- **Leaves (cite, suggest):** a native modal dialog, a summoned leaf under the Printed-Leaf Rule. It is the measure wide and drops 12vh from the top; it lies between the full-ink rule above and a hairline below, with no side borders, shadow or radius. The page beneath fades towards the paper (a 90% paper backdrop) rather than darkening. The title is rubric Amiri bold 1.375rem, sticky while the leaf scrolls, with a 44px close icon at the end. Escape, the close icon and a click on the faded page all close it, and focus returns to the button. It fades in over 180ms, and not at all under reduced motion.
- **Cite leaf:** the formats as tabs on a hairline: APA 7 (the house style, selected first), Chicago, MLA, BibTeX, RIS. Tabs are Latin runs; the current one is in `ink` with a full-ink underline, and arrows follow the reading direction. Citations in Amiri 1.0625rem, the address as an isolated Latin run. BibTeX and RIS are shown line by line, left to right, in the label face. Below a hairline: a muted note that the citation points at the fixed version, and the copy button, which reads «تم النسخ» with a check for 2.5s; a failure says so in rubric. The copy carries HTML too, so italics survive a paste.
- **Suggest leaf** (the feedback leaf, P4-01): titled «ملاحظة على المقالة». First the kind as the display leaf's radio row under a hairline (suggested edit, error report, complaint), then a muted intro that says where that kind goes, then the passage the reader had selected in the article text when opening it (a quote with a full-ink rule down its start edge and a remove control), then ruled fields like the tree filter: the label above, an optional muted hint, Amiri on a full-ink baseline that turns rubric and thickens by 2px on focus (P5-03). A muted line says that every field is required. A field's error is rubric label text under it, with the baseline in rubric too. Before the send action, Turnstile's widget in Arabic and the reading theme, its height held so the foot doesn't jump; its script loads only when the leaf opens. The label, hint and send action follow the kind. Sending turns the button muted; a refusal (too many, verification failed or expired, unavailable) is rubric label text beside the action, the reader's words kept and a fresh check asked for; a sent message is acknowledged in Amiri in place of the form.
- **Suggest beside a selection** (P4-01): selecting a passage of the article's text sets «اقترح تعديلًا» just under the selection's last line, inside the window: rubric label text with the suggest icon on paper inside a full-ink border, square, no shadow. It settles in from 0.25rem above over 160ms (none under reduced motion), never prints, and goes with the selection, Escape or an open leaf. Pressing it keeps the selection and opens the leaf with the passage quoted. The disclosures' feedback line, set as a link, opens the leaf as an error report.

**Opening (P3-07).** Below the head, in the reading column: the lead figure, then the summary, then the text. The infobox stands in an 18rem end margin beside them from 64rem, like a gloss (3rem gap, the opening's row kept to its own height); on narrower screens it follows the summary, so the reader meets the article's own words first.

- **Lead figure:** the measure wide, unnumbered (the body's figures keep «الشكل n»), loaded at once as the page's largest paint; a tall image is held to `min(36rem, 75svh)` and centered. Caption and credit in the body figures' voice: muted label 0.875rem, closed by a hairline.
- **Summary (الموجز):** opened by the full-ink rule; a label line with «الموجز» in rubric label bold 0.9375rem and, at the end, its own length in muted 0.75rem (words, with Arabic plural forms, and reading time, Arabic-Indic digits); then the summary in Amiri at lead size (1.25rem / 2), one paragraph per line of the field; closed by a hairline.
- **Infobox:** the same head as the summary (full-ink rule, the template's name in rubric label bold), then label-face rows of a muted term and its value split by hairlines, closed by a hairline. Readers see it although templates are staff records: the server reads only the template's name and row labels.

**Contents and reading progress (P3-08).** An article with two or more section headings has contents (المحتويات): its headings nested by level (h3 and h4 step 1rem in from the start edge), then «الهوامش» and «المراجع» when it has them.

- **In the margin (from 64rem):** below the infobox in the end column (or alone there), open, and held in view 1.5rem from the window's top while the text scrolls; a list taller than the window scrolls on its own, never the page.
- **In the column (narrower):** after the infobox, a closed disclosure; the head opens it. Without script it is a plain disclosure everywhere.
- **Form:** the summary's head (full-ink rule, «المحتويات» in rubric label bold, a muted chevron at the end that turns over when open, the whole head a 44px target), then entries in the label face, 0.875rem (nested 0.8125rem), `ink-muted`, no underline until hover; closed by a hairline. The section being read is rubric bold (`aria-current="location"`): the last heading past a line a quarter down the window, or the last entry once the page cannot scroll further. No bar beside the entry.
- **Progress line:** a 2px rubric line across the window's top edge, growing from the start side as the reader moves through the text (from its top at the window's top to its end at the window's bottom). Absent when the text fits the window, and in print. A line, not a surface; hidden from assistive technology, since the marked entry carries the same information.

**Citation and note leaves, back-links (P3-09).** Citations are author–date (APA 7) in muted `ink`; numbered notes are for content notes only.

- **Leaves:** a citation or a note call opens a leaf under its line (above it when the window has no room below): the summoned paper of the Printed-Leaf Rule, the column wide, between the full-ink rule and a hairline, like the author card. A head in rubric label bold 0.875rem («المرجع», «الهامش ٣»), then the entry in Amiri 1rem (a Latin source left to right), then below a hairline a muted underlined link to it in its list and, for a reference, the copy button of the cite leaf («نسخ المرجع», then «تم النسخ» with a check). It opens after a 300ms rest of the pointer, or on a click or Enter, stays while the pointer is on it, and closes with Escape (focus back on the marker), a press elsewhere, or following a link in it. From the keyboard, focus goes into the leaf. The leaf shows a copy of the entry already on the page; without script, markers are plain links to the entries.
- **Markers:** the open leaf's marker, and a marker a back-link lands on, are rubric with a `rule-strong` underline.
- **Back-links:** after each note, and after each reference the text cites, a muted up-arrow back to the place in the text; a reference cited in several places gets the arrow and then Arabic-Indic numbers, one per place, in reading order (the text, the blocks that show, then the notes). A reference listed but not cited has none.
- **Lists:** notes numbered in Arabic-Indic digits in calling order; references in house APA 7, Arabic sources first, each group alphabetical.

**Links, credits and disclosures, versions (P3-10).** Three apparatus sections follow the references, each opened by the short full-ink rule with a rubric Amiri heading, and each listed in the contents.

- **Rows:** a `dl` of ruled rows with `rule` hairlines between them. From 40rem up, the term sits in a 9rem column in the label face (muted, 0.8125rem) and the entries take the rest in Amiri 1rem. Below 40rem the term sits above its entries.
- **Entries:** in links lists, each entry is its title as a link, then its code as a Latin run (label face, 0.75rem, muted, tracked). The space between them goes on the link (`margin-inline-end`), because the code's own inline start is its far side. An editor's note sits on its own muted line underneath.
- **صلات المقالة (links):** broader, narrower and related articles, read from both ends; tree cross-links by type; the primary dossier; related dossiers; terms. A row shows only when it has entries, and the section shows only when one row does.
- **الإسهام والإفصاح (credits and disclosures):** scientific editor; reviewers who agreed to be named, each with the kind of review; conflict of interest (the statement when declared, a line saying none was declared otherwise); AI use (only when substantial); acknowledgements; licence (always, with a `rel="license"` link); and a feedback link, a mailto to the site's contact address, shown only when that address is set, until P4-01.
- **سجل الإصدارات (versions):** newest first. Each row heads with the version (linked to its fixed address, or bold ink and marked «هذا الإصدار» when it is the version on the page), then the date and the kind of change in the label face. The note follows in the text voice, and a correction's reason follows it in muted text.
- **Correction notice:** at the head of a version produced by a substantial correction or a restored text. It sits between `rule` hairlines under the action bar. The label «إشعار تصحيح» is in rubric label bold, the account and the reason are in Amiri, and a link leads to the version history.

**Display and print (P3-11).** Two more buttons in the action bar: «العرض» and «اطبع أو احفظ PDF».

- **Display leaf:** a leaf titled «خيارات العرض» with two native radio groups on `rule` hairlines. The legend is in muted label 0.8125rem; options are in the label face, muted, and ink when chosen; the radio takes `accent-color: rubric`. Text size has four steps (عادي, كبير, أكبر, الأكبر), and each option is set at the size it names. Contrast is عادي or عالٍ. A muted note says the choice holds across the site in this browser.
- **Text size:** scales the root size (×1, 1.125, 1.25, 1.375), so text, measure and spacing grow together, like the browser's text zoom. Breakpoints don't move.
- **High contrast:** keeps the paper. `ink-muted` and `rubric` move toward the ink (about 12:1) and `rule` becomes a visible line (about 4.4:1), so hairlines and link underlines read. Each theme has its own values. It follows `prefers-contrast: more` unless the reader chose otherwise.
- **Both preferences:** stored in localStorage and applied as `data-text-size` and `data-contrast` on `<html>` by the inline head script, before first paint.
- **Print:** always white paper and black ink, whatever the theme or contrast. The root is 81.25% (body about 11.5pt), times the reader's text size.
  - Hidden: the site header and footer, the action bar, the contents, leaves, video frames, and the feedback row.
  - The margin's infobox joins the single column, and the measure holds.
  - Figures, tables, rows and notices don't split, and headings stay with what follows.
  - A print-only source line under the head names the encyclopedia, the code, the version and the version's fixed address, between hairlines.
- **PDF:** the browser's print dialog («حفظ بتنسيق PDF»). The browser keeps the Arabic shaping and the self-hosted fonts.

Not yet specified: justified body text, Arabic-Indic section numbering of headings, body figures and tables (P3-21).

## Elevation & Depth

Flat. There is no shadow vocabulary and no tonal layering of surfaces; every element sits on the one paper. Depth and grouping are conveyed by rules: a hairline separates, a full-ink rule announces structure. The only `box-shadow` in the build is the search field's focus state, a 2px rubric line directly under its baseline — a thickened underline, not elevation.

**The Printed-Leaf Rule.** Nothing floats. No drop shadows, no raised surfaces, no blur; state is shown by colour and line weight. The one exception is a leaf the reader summons (on the article page the author card, the cite and suggest leaves, the citation and note leaves, and the suggest button a selection calls up; on any page the search field's suggestions): paper laid over the text, the measure wide, between the full-ink rule and a hairline, still without shadow or side borders, and gone with Escape.

## Shapes

Square. Radius is zero everywhere; the focus outline's 1px radius is the only softening. Shapes are drawn as horizontal lines: the 1px full-ink masthead rule, the 6rem apparatus rule, 1px rose hairlines bounding the provenance strip and separating list rows, the 1px full-ink search baseline. Icons are 20px line drawings at 1.5px stroke with round caps, in `currentColor`.

**The Ruled-Not-Boxed Rule.** Group with a rule above, below, or between — never with a four-sided border or a filled panel.

## Components

### Links

Rubricated text with a quiet underline.

- **Rest:** `rubric` text, 1px underline in `link-rule` at 0.35em offset: a step darker than the hairline (3.7:1 on paper, 3.6:1 at night), since maroon is too near the ink to tell a link by colour alone (P5-03). A link inside running text always keeps its underline; one that stands alone in a list or a row may drop it. Citations keep `ink-muted` with the same underline (none in print).
- **Hover:** text to `rubric-hover`, underline to the text colour; 160ms colour transition, ease-out (cubic-bezier(0.16, 1, 0.3, 1)).
- **Focus:** 2px `rubric` outline, 3px offset (global `:focus-visible`).

### Search field (signature)

A search box set as a ruled line rather than a boxed input.

- **Style:** transparent input on paper, lead size, no border except a 1px `rule-strong` baseline under the whole row; placeholder in `ink-muted`. Width capped at the measure, centered.
- **Submit:** text-plus-icon button in the label face, `rubric`, 44px minimum height, no fill and no border; hover to `rubric-hover`.
- **Focus:** baseline turns `rubric` and thickens with a 2px rubric line beneath; a keyboard-focus outline (2px rubric, 4px offset) wraps the row.
- **Behaviour:** plain GET form, works without JavaScript.
- **Suggestions (P3-13):** from two letters, after a 150ms pause, up to six entries drop under the baseline as a summoned leaf: paper, no shadow or side borders, rows on `rule` hairlines closed by a hairline (the masthead's, 26rem wide with 1rem of paper either side, opens with the full-ink rule). A row is the title in Amiri 1.125rem `ink`, the reader's words in bold, and the entry's kind muted in the label face at the end; the last row, «كل النتائج عن «…»», is rubric label text and submits the form. The active row turns rubric with a `rule-strong` underline. ARIA 1.2 combobox: arrows move (wrapping), Enter opens the row, Escape closes the list and keeps the words; a polite live line counts the suggestions.

### Icon buttons

- **Style:** 44px square hit target, 20px line icon, `ink-muted`, no background.
- **Hover:** icon to `rubric`, 150ms colour transition.
- **Theme toggle:** moon in light theme, sun in dark; exposes state with `aria-pressed`.

### Article entries (home)

Articles listed on the home page, as entries of the edition, never cards.

- **Section:** opened like the apparatus list: the 6rem full-ink rule, a rubric title and a muted label note on one baseline. All home sections share the 56rem column. A section with no entries is not shown.
- **Featured entry:** title in rubric Amiri bold 1.5rem (a link without underline; hover to `rubric-hover` with the underline), summary in `ink` at 1.125rem clamped to three lines, then the apparatus line; 24px vertical padding and a hairline below; two columns from 48rem.
- **Latest entry:** the title alone in `ink` Amiri 1.25rem (hover to `rubric`), then the apparatus line; 16px vertical padding, hairline below, one column.
- **Apparatus line:** label face, `ink-muted`, 0.875rem: the domain, the publication date (Arabic-Indic digits, long form) and the article code in the tracked code style (`lang="en"`), spaced by 12px with no separators.

### Classification tree (signature)

The tree page sets the classification as an apparatus of nested entries.

- **Title block:** headline title, lead intro capped at the measure, and a hairline-bounded label line with the release and counts in words.
- **Row:** the Arabic name at 1.25rem in `ink` (domains 1.5rem bold `rubric`) on the start side; the article count (only when above zero) and the code in the tracked code style, muted, on the end side; 12px vertical padding, hairline below. A domain's row closes with the full-ink rule. Below 640px the count and code sit on a second line.
- **Disclosure:** native `<details>`; a 16px line chevron (1.5px stroke) before the name points along the reading line when closed and down when open (200ms rotation). Leaves keep the chevron's space so names align.
- **Levels:** each level's list is inset and drawn with a 1px `rule` hairline down its start edge, never boxed.
- **Controls:** the filter is a ruled field (label above in the label face, 1.125rem Amiri input, full-ink baseline that turns rubric and thickens on focus); expand and collapse are rubric text buttons in the label face. While filtering, the tree gives way to a results list: a muted count over the full-ink rule, then rows with the node's place («ضمن …») in muted label text beneath the name.
- **Empty:** before any node is public, a centered lead-size notice under the full-ink rule.
- **Links:** names link to the node's page (domains rubric, others `ink`; hover to `rubric-hover` with the underline). The disclosure is the chevron alone in the row's leading space, so no link sits inside a `<summary>`; its glyph sits in 28px and its hit area reaches 44px into the start margin, clear of the name.

### Search page (P3-13)

The search page is the edition's index of hits, not an application screen.

- **Title block:** the rubric headline «البحث», the search field, and before any query a muted label line on what can be searched (Arabic term, English name, code).
- **Columns:** from 64rem the hits (start side) and the facets (end side, 15rem), 4rem apart, in a 64rem block; below, one column with the facets folded in a `<details>` («تضييق النتائج», rubric label summary over a hairline) under the count.
- **Count:** label face, muted, over the full-ink rule: «٧ نتائج عن «الخلية»», the words in `ink`. Past a thousand hits, a muted note to narrow.
- **Hit:** like a latest entry: the title in Amiri 1.25rem `ink` (hover rubric with the underline), the English name beneath as a muted Latin run, the summary in Amiri 1.0625rem clamped to three lines, then the apparatus line: kind, domain, field, level, date, code. The reader's words are bold in the title, English name and summary: weight, never a fill. Hairline below; no numerals (the code is the identity).
- **Facets:** النوع, المجال, الحقل (once a domain is chosen), مستوى المقالة (unless the kind excludes articles). Each opens with the 6rem full-ink rule and a rubric Amiri bold 1.125rem title; rows on hairlines, 44px, label face 0.9375rem `ink`, the count muted at the end in Arabic-Indic digits. «الكل» first; the chosen row is rubric with a `rule-strong` underline and links back to the list without it. A value with no hits is not shown (the chosen one always is). Counts are each facet's own, as if its choice were open.
- **Pages:** «السابق» and «التالي» as rubric label links at either end, «الصفحة ٢ من ٥» muted between.
- **Empty:** «لم نجد مدخلًا يطابق «…»» in Amiri 1.25rem, then a short list: check the spelling or try a synonym or the English name, fewer words, remove the filters (when set), browse the tree.
- **Unavailable:** with no search server, a centered lead notice under the full-ink rule and a link to the tree.
- **Codes:** a code typed exactly (`MAA-…`, `MAC-…`, `MAK-…`) goes straight to its entry.

### A–Z index (P3-14)

The index is set like a dictionary's: initials in the margin, titles beside them.

- **Title block:** as the tree's: the rubric headline «الفهرس الألفبائي», a lead line on how titles are filed (by the first letter after «ال», so «الخلية» is under خ), and a hairline-bounded label line with the article count.
- **Letter strip:** the 28 letters in hijāʾī order on one line between hairlines (wrapping on phones), each a 44px-tall target in Amiri 1.25rem. A letter with entries is rubric bold and links to its group; one without is `ink-muted`, regular, and not a link. «أخرى» (titles with no Arabic initial) joins at the end in the label face, only when it has entries.
- **Group:** from 48rem a 6rem start column holds the rubric initial in Amiri bold 3rem under the full-ink rule, with the count and «إلى الحروف» in the label face beneath; the entries sit beside it. Below 48rem the initial sits above its entries with the count and link on its baseline.
- **Entry:** the title in Amiri 1.25rem `ink` (hover rubric with the underline), then the apparatus line: domain, English title (Latin run), code. Hairline below; two columns that read down from 40rem; no numerals.
- **Order:** by the title with «ال» set aside and marks ignored, hamza forms of alif filed under ا; letters with no entries have no group.
- **Empty:** before any article is published, a centered lead notice under the full-ink rule.
- **Home teaser:** the last home section, «الفهرس الألفبائي» with the count as its note, the same strip linking into the index, and «الفهرس كاملًا» as a rubric label link at the end. Shown when the Home global's «إظهار مدخل الفهرس الألفبائي» is on and an article is published.

### Author pages (P3-15)

An author's page is an entry of the edition, set like the node page's head; the authors' list is set like the A–Z index's entries.

- **Author page:** centered title block: a one-crumb trail back to the authors; the portrait when there is an approved image, 8rem wide at 4:5, square-cornered, no frame; the Arabic name as the rubric headline, the English name beneath in the Latin run; the title and affiliation at lead size; then the hairline-bounded label line: ORCID (Latin run, rubric link) and the article count. The bio follows in the reading measure as a card part (6rem apparatus rule, rubric heading at 1.25rem, Amiri 1.25rem paragraphs), then the articles as a section of article entries, newest first.
- **Authors' list:** the title block with the count line, then rows under the full-ink rule: the name in ink at 1.25rem over the title and affiliation and the English name (muted), the article count at the end in the label face. Only authors a public article credits are listed or have a page.
- **Byline:** the author's card closes with «صفحة المؤلف» in the label face (rubric, underline on hover); a name with no card but a page is an ordinary ink link with a `rule-strong` underline.

### About page (P3-16)

The about page reads like an entry of the edition with its staff list after it.

- **Text:** centered title block (rubric headline, the introduction at lead size beneath), then the about text in the reading measure, set by the article body's renderer and styles (rubric section headings, notes if any).
- **Team:** an apparatus section (6rem full-ink rule, rubric title at 1.5rem, the introduction in the measure), then one part per group in a fixed order (leadership, editorial board, knowledge engineering, advisory board, technical team), each a rubric title at 1.25rem over a `rule-strong` line. Members are entries in one column on phones and two from 40rem, each closed by a hairline, never cards: the portrait when there is an approved image (5rem wide at 4:5, square-cornered, on the start side), the name in ink Amiri at 1.25rem (an ink link to the author page when the member has one), the role muted in the label face, the bio in Amiri. A group with no listed members is not shown; with none at all, there is no team section.
- **Privacy:** only members who agreed to be listed appear, and no member's email is on the page. Writing to a member goes through the contact page (P3-18).

### Policy pages (P3-17)

The foundational documents are entries of the edition; the policies page is their contents.

- **Policies page:** centered title block (rubric headline «السياسات والمنهج», the introduction at lead size), then apparatus sections at 1.5rem: «الوثائق», each published document an entry (title in ink Amiri 1.25rem, the version and effective date muted in the label face, hairline below); before any is published, a lead-size line saying the documents appear once approved, never a draft. Then «قرارات الانتقاء» with its note: per dossier readers can see, the topic as an entry linking to its page, the date of selection and the code on the apparatus line, the published summary in Amiri beneath. Shown only when there is one.
- **Document page:** the author page's head: a one-crumb trail back to the policies, the rubric headline, the hairline-bounded label line (the version in bold ink, «ساري منذ» and the date, and the PDF as a rubric link with a line download icon and its size when one is attached), then «اطبع أو احفظ PDF» as an action. The text follows in the reading measure through the article body's renderer; the HTML is the reference and the PDF a copy. Last, «سجل الإصدارات» as the article's versions section: the current version named «هذا الإصدار», the earlier published ones beneath with their dates and change summaries, newest first. Version numbers in Arabic-Indic digits.
- **Print:** the article's print styles: actions hidden, a source line (the encyclopedia, the version, the address) under the head.

### Contact page (P3-18)

Set like the policies page: a centered title block (rubric headline «اتصل بنا», the introduction at lead size), then apparatus sections at 1.5rem.

- **Introduction:** with channels set, the lead points to them; with none set but the form open, it points to the form below, and the empty notice is left out (the form is the page's content).
- **Channels:** «القنوات الرسمية», each channel set from the site settings a row closed by a hairline: its name muted in the label face (a 9rem column from 40rem, above the value on phones), the value at 1.25rem: email and phone as rubric links in the Latin run (`dir="ltr"`, tabular phone digits), the address in Amiri as written, accounts by platform name. With none set, a lead-size line says they are not yet announced.
- **Form** (shown once Turnstile is configured, P4-03): «راسلنا» with its note, the suggest leaf's ruled fields in the reading measure: «إلى» as a native list on the same baseline with the tree's chevron at the end (the editorial office first, then members who agreed to messages, grouped by team section, by id, never an address), name, email (with its privacy hint), subject, message, then Turnstile (drawn in the reading theme once the reader starts writing, never on page load) and the send action. Errors under each field in rubric; the first field at fault takes focus; each refusal from the endpoint is named in the status line beside the send action (too many messages, verification, a member who no longer takes messages, which returns focus to «إلى»), and the reader's words stay; after sending, a lead-size thank-you replaces the form.
- **About page:** once the form is open, a member who agreed to messages gets «مراسلة» under the bio in the rubric label face (the accessible name adds theirs), opening the form addressed to them.

### Not-found, error and tombstone pages (P3-19)

A page that isn't there is still a page of the edition, inside the masthead and footer, never a bare system screen.

- **Not found (404):** set like the search page: centered rubric headline «الصفحة غير موجودة», the explanation at lead size in the measure (the link may have changed or been mistyped), the full search field, then «طرق أخرى» (a muted label-face title) under a hairline: the start page, the tree and the A–Z index (once listed) as rubric links in the label face, 44px tall. Any unknown address gets it (after a check for a hand-made redirect), and every page that finds nothing.
- **Error (500):** the same frame: «تعذّر عرض الصفحة», saying the fault is ours, a «إعادة المحاولة» button (hairline full border, rubric label text), the error's reference muted in the label face with a note to quote it when writing to us, then the search and the ways on. If the layout itself fails, the same content renders in its own document, the theme following the system.
- **Tombstone (archived article, 404):** set like the withdrawal notice: the strip «مقالة مؤرشفة» with the code, the title the link pointed at as the headline, one paragraph saying it was archived and its text and versions removed, «كانت ضمن» and the node it sat under after a hairline, then the search filled with its title and the ways on. Its slug, old slugs, code link and version links all show it.

### Classification node page

A node's page is an entry of the edition, set like the article page's head.

- **Title block:** centered; a breadcrumb trail in the label face (`ink-muted`, small line chevrons between) from the tree through the node's ancestors; the Arabic name as the rubric headline, the English name beneath in the Latin run; then the hairline-bounded label line: level, code, release, article count (when above zero). An archived node adds a lead-size notice closed by the full-ink rule.
- **Card:** in the reading measure. Each part (definition, scope, includes, excludes) opens with the 6rem apparatus rule and a rubric heading at 1.25rem; the definition in Amiri 1.25rem with its source muted beneath; synonyms and English alternates as a two-column definition list after a hairline; includes and excludes as rows with hairlines.
- **Apparatus sections:** branches (tree rows), knowledge links (name and note at the start, link type and code muted at the end), nodes linking to it, articles and related articles (article entries), sources (hanging indent). Each opened like the home's sections at a 1.5rem title; a section with no entries is not shown.

### Navigation (masthead)

- **Style:** full-width bar over a 1px full-ink rule; 40px brand mark (brand variant in light, light variant in dark) and the name in Amiri bold rubric (1.125rem on phones, 1.5rem from 640px); at the end, the sections, search and theme.
- **Notice line:** when Site settings enable a banner, a centered label-face line in `ink` above the bar, closed by a hairline. Plain text, no colour fill.
- **Sections:** label face, 0.9375rem, `ink`, 44px tall; hover to `rubric`; the current section in `rubric` with a `rule-strong` underline at 0.6em offset (`aria-current="page"`). The row carries the tree, the A–Z index and about; the menu and the footer carry every section. A section is listed only once its page has something on it (`siteSections`, P3-21): the tree always; the index once an article is public; the authors once one credits a listed author; about once it has text or a team; the policies once a document or selection summary is published; contact once a channel is set or its form is open (P4-03).
- **Search:** on inner pages from 64rem, a compact ruled field (15rem, body size, short placeholder, icon-only submit) with the search field's focus treatment; elsewhere the search icon button. The home and search pages keep the icon only: their own field is the search. So do the not-found, error and tombstone pages, which carry the full field.
- **Mobile (below 48rem):** a menu icon button (lines, a cross when open; `rubric` while open) folds every listed section. Open, they lie in the page flow under the bar as apparatus rows (Amiri 1.25rem, hairlines between), followed by the theme switch as a labelled row; nothing overlays the page. Escape and navigation close it. Without sections there is no menu button, and the theme switch stays in the bar.

### Empty pages

A page with nothing to list yet (A–Z index, authors, about, policies, contact) keeps its centered title block and says so in one place: the notice at lead size in the measure, centered under a full-ink rule, then «تصفّح شجرة التصنيف» as a rubric label-face link, 44px tall (`EmptyNotice`, P3-21). Its introduction promises nothing the page lacks (contact before any channel and while its form is closed: «هنا تُعلَن قنوات التواصل…»). Such a page is out of the masthead, menu and footer until it fills.

### Footer (colophon)

- **Structure:** a hairline above; from 48rem three columns (1.4 : 1 : 1): the encyclopedia (name in rubric Amiri bold 1.25rem, description and publisher in muted label), the sections («الأقسام»), the contacts. Columns are titled in rubric Amiri bold 1.125rem. Below, a hairline the width of the content and a line with the licence (`CC BY-SA 4.0` link, `rel="license"`) at the start and the Latin wordmark at the end.
- **Contacts:** a definition list in the label face, muted terms (البريد، الهاتف، العنوان) beside their values; email and phone are Latin runs and links (`mailto:`, `tel:`); accounts as text links named by platform after a hairline, no brand glyphs.
- **Truth:** a column shows only when it has entries; contacts and accounts come from Site settings and show only when set.
- **Targets:** links are 44px tall on touch widths, 36px from 48rem.

### Provenance strip

Centered row of short facts (authorship, review, publisher) in the label face, `ink-muted`, bounded above and below by rose hairlines, 8px vertical padding, capped at the measure. Shows only facts that are true.

### Apparatus list (signature)

The entry list of the edition's apparatus.

- **Row:** Arabic name in Amiri at lead size on the start side; the code in the tracked Latin code style, muted, on the end side; baseline-aligned; 16px vertical padding; 1px rose hairline below.
- **Opening:** introduced by the short full-ink apparatus rule and a rubric title with a muted label note on the same baseline.
- **State:** a row whose node has a page links its name (on the home, once the domains come from the approved tree), set like the tree's domain rows: rubric bold, so it reads as a link at rest (P3-21); the documented fallback rows stay text in `ink`.

### Email (P4-04)

Every email is one leaf in the same world, set by `src/email/template.ts`: pale `paper`, a 560px column, right to left. The site name in rubric Naskh bold at the lead size (20px), then the short full-ink apparatus rule (96px, 1px). The greeting and text in the Naskh stack (Amiri, Noto Naskh Arabic, Geeza Pro, Traditional Arabic) at the body size, 19px / 1.9 (the quote too); the apparatus rows (label in `ink-muted`, value in `ink`, codes and addresses as Latin runs) in the sans. A quoted passage sits in a full `rule` hairline box, never a bar down one side. The action is a bold rubric link with its underline offset, never a filled button (the Rubric-Only Rule), followed by the address written out. A `rule` hairline, then the colophon: why the email came, the site name and address. A dark scheme follows the night tokens where the client honours `prefers-color-scheme`. No web fonts, images or scripts; the same words go as plain text.

### Newsletter sign-up (P4-05)

One form wherever it stands (`NewsletterForm`, `.mk-signup` in the site sheet): the label in the
sans, an optional muted hint, then the suggest leaf's ruled field and the action on one hairline:
the address set left to right in the sans, «اشترك» a bold rubric word at the line's end, never a
filled button. Focus and an error turn the hairline rubric. Turnstile's box and the rubric status
line follow beneath; once sent the form gives way to one Naskh sentence. In the **footer** it
sits under the encyclopedia's description, with a rubric «النشرة» heading and a muted line; on the
**home** it is the last section, the intro beside the form from 48rem; on **`/النشرة`** it stands
alone under the title block, centred in the measure. Only one a page: the footer's steps aside
where the page has its own. **Following an email's link** the page shows the title, one sentence
and one bordered button (the not-found page's retry); the answer replaces them.

## Do's and Don'ts

### Do:

- **Do** rubricate headings and the site name in `rubric` bold Amiri; keep body and list text in `ink`.
- **Do** separate with 1px `rule` hairlines and reserve `rule-strong` for structure (masthead, apparatus opener, search baseline).
- **Do** open apparatus sections (lists, notes, sources) with the short 6rem full-ink rule.
- **Do** cap running text at the 40rem measure and center title blocks.
- **Do** set codes and Latin runs with `lang="en" dir="ltr"` in the tracked label style.
- **Do** use logical properties (`ms-`, `start-`, `margin-inline`) so layout holds in RTL and a future LTR UI.
- **Do** keep interactive targets at least 44px and give every control the 2px rubric focus outline.
- **Do** define colour only through the semantic tokens so both reading themes stay correct.

### Don't:

- **Don't** fill surfaces with maroon or use it for large areas; it is a rubric.
- **Don't** use cards, boxed panels, rounded tiles or four-sided borders to group content.
- **Don't** use drop shadows or elevation; the search field's 2px focus underline is the only shadow and it is a line.
- **Don't** add ornament: arabesque, faux-manuscript texture, gradients, glass.
- **Don't** set running Arabic text or headings in the sans, or labels and codes in Amiri.
- **Don't** add ordinal numerals to coded lists; the code is the identity.
- **Don't** show navigation links, counts or facts for pages and data that do not exist yet.
