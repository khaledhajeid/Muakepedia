---
version: 1
slug: 'src-app-frontend-page-tsx'
primary_target: 'src/app/(frontend)/page.tsx'
related_targets: ['src/app/(frontend)/layout.tsx', 'src/app/(frontend)/styles.css']
---

## Scope

Public-site foundation (P0-15): root layout, design tokens (light + dark), Arabic type, RTL base, and the home page as the first in-world surface. Mode: Read. The article page (P3) inherits this world.

## Audience and job

Arabic readers (students, researchers, general public, teachers/journalists), evenly split phone/desk. Home must say what Muakepedia is, offer search (placeholder until P4), and show the seven domains of the tree. No invented counts, testimonials or articles.

## Constraints

Binding brand colors (PRODUCT.md). Dark reading theme at launch. Must not feel like: news-portal clutter, ornamental heritage (no arabesque, faux-manuscript texture), generic tech/startup (no gradients, glass cards), stiff government/academic grey.

## Adaptations (product truth)

- Masthead nav (tree, index, about) is deferred until those pages exist; no dead links. The masthead carries a search entry and the theme toggle.
- Domain rows are inert text until node pages land (P3); they become links then.
- Dark rubric is a low-chroma rose #D2A6B6 (maroon fails contrast on charcoal); dark ink is soft #FBF5F7.
- A hairline-bounded provenance strip (specialist authors · editorial review · publisher) sits under the statement of purpose.

## Direction contract

THESIS: Every page is set like a modern Arabic critical edition (كتاب محقَّق): a quiet text block, rubricated headings in brand maroon, and the apparatus (codes, sources, notes, structure) visible beneath a hairline. It refuses the category default of a sidebar-plus-infobox wiki and the card-grid portal.

OWN-WORLD: Slate-paper ground #F8F9FA (dark: charcoal #1E1E24 with soft #FBF5F7 ink), charcoal ink, maroon #5C1D3A as rubric only (titles, numerals, rules' accents, links); hairline rules #E8D5DD and one full-ink rule above the apparatus. Amiri for text and display, Noto Sans Arabic for small apparatus labels. Centered title blocks, justified Naskh body, Arabic-Indic numerals for section numbering. No cards, no shadows, no rounded tiles, no ornament.

STORY: A reader understands within one viewport that this is an authoritative Arabic scientific encyclopedia, trusts it because its structure and provenance are shown plainly, and moves to search or into one of the seven domains.

FIRST VIEWPORT: Home: thin masthead (mark + rubricated name, search entry, theme toggle; nav deferred) over a full-ink rule; a centered title block — the name large in rubric, one-line statement of purpose, a hairline-bounded provenance strip, a search field set as a ruled line; below a short full-ink apparatus rule, the seven domains as an apparatus list (Arabic name, Latin code MAK-xxx in small sans; codes, not numerals, carry identity) in two columns, hairline-separated. Primary action: the search field.

FORM: Critical Edition Apparatus — position 1 on my ordered list (chosen as IMPECCABLE’S PICK over the assigned candidate 7, Bilingual Wayfinding). seed:3c8ce1524aebb674

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
