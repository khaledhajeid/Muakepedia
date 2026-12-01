# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Arabic readers who need trustworthy science in Arabic. There are four groups, all of them primary:

- **Students** (university and advanced secondary) looking up concepts for study and assignments.
- **Researchers and academics** who need precise definitions, sourced claims and citable references.
- **The educated general public**: curious readers who want reliable science explained in clear Arabic.
- **Teachers and journalists** who explain science to others and need sources they can cite and link to.

Behind the public site is an editorial staff working in the admin (`/admin`):

- **Super Admin.**
- **Editors**, each scoped to subtrees of the classification tree. They publish directly within their scope.
- **Reviewers**, created by an editor. Their changes need that editor's approval.
- **Knowledge Engineer**, a capability for tree governance.

## Product Purpose

Muakepedia (موسوعة مُواكب عربي العلمية, pronounced _Muwākib_ with a damma on the meem) is an Arabic scientific encyclopedia. It publishes expert-written, editorially reviewed articles in native Arabic. Every article is anchored in a formal knowledge-classification tree.

Success means two things:

- A reader finds an authoritative Arabic article, understands it, and can cite it.
- The tree makes adjacent knowledge discoverable through typed links.

## Positioning

- **Expert-written and reviewed.** Articles have named specialist authors and pass editorial review. Anyone can suggest edits; only staff can edit.
- **Classification tree as backbone.** A five-level disciplinary tree (domain › field › discipline › sub-branch › topic). Each article has exactly one primary placement plus typed knowledge links: foundational, methodological, applied, thematic, regional, associative. Identifiers are stable and immutable (`MAK-`, `MAA-`, etc.). Defined in `docs/reference/classification-methodology.pdf`.
- **Original Arabic science.** Articles are written natively in Arabic with careful terminology, not translated from English. English names appear as secondary metadata.
- **Institution-backed.** Published by مُواكب عربي, which stands behind the content.

## Operating Context

- Readers arrive mostly from search engines and shared links to a single article. They browse the tree, the A–Z index and search to go deeper.
- The article page is the core surface. It is modeled on the depth of https://arabica.dohainstitute.org/pages/biochemical-antagonism.aspx:
  - footnotes with popovers, a references section and a cite modal
  - an infobox, a sticky table of contents and a summary
  - numbered figures and tables
- Readers cite articles in academic work, so citation formats matter: Chicago, APA, MLA, BibTeX, RIS.
- Staff work daily in the admin. Their work covers drafts, revisions with side-by-side diffs, a feedback inbox and tree governance (node proposals with minor/major routing).

## Capabilities and Constraints

- **Language:** the UI is Arabic-only at launch and RTL-first. Strings stay centralized so an English UI can follow post-launch. Latin terms, binomials, formulas and English names appear inline in Arabic text.
- **Routes:** URLs use Arabic slugs, e.g. `/مقالة/<slug>`. A stable `/a/MAA-xxxxxx` route redirects to the canonical slug.
- **Rich content:** footnotes, citations, figures, captioned tables, math (KaTeX) and chemistry (mhchem).
- **Public interactions:** no reader accounts. Readers can:
  - send private feedback or suggestions on an article
  - use a contact form
  - subscribe to the newsletter (double opt-in)
- **Public pages:**
  - home: intro, search, the 7 domains, featured and latest articles
  - the classification tree page and node pages
  - article pages, author pages, an A–Z index and search
  - about, with a team grid
  - the editorial policy, as HTML plus a PDF download
  - contact
- **Archive, never delete:** nodes and articles that have material are archived with redirects, never deleted.
- **Post-launch:** concept and term registries (MAC/MAT), research dossiers (MAD), the Subject & Area axis, a graph view and an English UI.
- **Undecided:** the production domain, and the license for site content. Code is MIT; content is not.

## Brand Commitments

- **Name:** موسوعة مُواكب عربي العلمية / Muakepedia. The diacritic on مُواكب is part of the name.
- **Mark:** an arch (a gate) framing a globe, with a path leading in. It comes in brand, charcoal and light variants (`assets/brand/`, see its README).
- **Brand colors (binding):**
  - brand `#5C1D3A`, dark `#421429`, light `#7A284E`, soft `#FBF5F7`, border `#E8D5DD`
  - charcoal `#1E1E24`, slate background `#F8F9FA`
- **Voice:** scholarly, precise and calm, in Modern Standard Arabic. Authoritative without being academic jargon for its own sake.

## Evidence on Hand

- **Classification methodology:** `docs/reference/classification-methodology.pdf` (Foundational Document No. 3, v0.1). Tree v0.1 has 7 domains and 23 fields.
- **Logo files:** `assets/brand/`.
- **Articles:** being written now, by specialist authors. The first set arrives around launch. No article content exists in the repo yet.
- **Not available yet; must not be fabricated:**
  - testimonials, partner logos or press
  - readership numbers or article counts
  - DOIs
  - team members' names and photos, which come from the CMS

## Product Principles

1. **Trust is the product.** Authorship, review status, dates, sources and stable identifiers are visible and honest. Anything that looks unverified or promotional erodes the core value.
2. **Reading comes first.** Long-form Arabic scientific text must be comfortable to read and easy to navigate and cite. Everything else on the article page serves that.
3. **Make the structure visible.** The classification tree and typed links are a distinct strength. Surface them so readers discover related knowledge, without turning articles into navigation mazes.
4. **Arabic-native, not translated.** Typography, layout direction, terminology and examples start from Arabic. Latin script is secondary.
5. **Editors work with confidence.** Admin workflows make scope, status and review state unmistakable, because a wrong publish is costly.

## Accessibility & Inclusion

- WCAG 2.2 AA.
- Readers can adjust font size and contrast on articles.
- Correct `lang="ar"` and `dir="rtl"` on Arabic, and `lang` and `dir` set on embedded Latin runs.
- Arabic screen-reader support is tested manually.
- Fully keyboard-navigable: tree, table of contents, footnote popovers and modals.
- A print stylesheet and PDF export.
