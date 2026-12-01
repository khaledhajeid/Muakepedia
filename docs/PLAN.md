# Muakepedia — موسوعة مُواكب عربي العلمية

## Approved Architecture & Execution Plan

- **Status:** Approved — 2026-12-01
- **Public name (Arabic):** موسوعة مُواكب عربي العلمية (pronounced _Muwākib_, damma on the meem)
- **Latin/product name:** **Muakepedia**
- **Foundational reference:** `docs/reference/classification-methodology.pdf` — «منهجية التصنيف المعرفي وهندسة الشجرة الموسوعية» (Foundational Document No. 3, v0.1)
- **Article page reference:** https://arabica.dohainstitute.org/pages/biochemical-antagonism.aspx
- **Task tracker:** [`docs/TASKS.md`](./TASKS.md)

---

## 1. Approved decisions

| Topic                                                    | Decision                                                                                                          |
| -------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| Hosting                                                  | **Option A (managed):** Vercel + Neon Postgres + Cloudflare R2 + Meilisearch Cloud + Resend, Cloudflare DNS       |
| Name                                                     | **Muakepedia** (Latin); Arabic name above                                                                         |
| URL slugs                                                | **Arabic slugs** (e.g. `/مقالة/التضاد-البيوكيميائي`); stable ID route `/a/MAA-000123` redirects to canonical slug |
| Editor publishing                                        | Editors publish directly **within their permitted subtree** — no second approval                                  |
| Concepts/Terms (MAC/MAT), Dossiers (MAD), Research Units | **In MVP if the content/data already exists; otherwise post-launch** (to confirm — see TASKS `P0-00`)             |
| UI language                                              | **Arabic only at launch** (codebase kept i18n-ready, no English UI shipped)                                       |
| Frontend design                                          | **impeccable** skill, starting with `impeccable init`                                                             |
| Commits                                                  | **No AI/Claude signature or co-author lines** in commits or PRs                                                   |

---

## 2. Foundational reference summary (Doc No. 3)

- **Five-level scientific tree (Disciplinary axis):** L1 domain (مجال) › L2 field (حقل) › L3 discipline (علم/تخصص) › L4 sub-branch (فرع) › L5 topic (موضوع).
- **7 L1 domains:** MAK-NSC (Mathematical & Natural Sciences), MAK-ENG (Engineering & Technology), MAK-CIS (Computing & Information Sciences), MAK-HMS (Health & Medical Sciences), MAK-HSS (Human & Social Sciences), MAK-LAS (Language & Literary Studies), MAK-ELS (Environmental & Life Sciences); **23 fields** in tree v0.1 (each marked active مفعّل / listed مُدرج).
- **Articles are not a tree level.** Each article/concept has **exactly one primary placement** (موضع رئيس) + unlimited **typed knowledge links**: foundational, methodological, applied, thematic, regional, associative (SKOS `broader`/`narrower`/`related` sub-properties).
- **Four axes:** Disciplinary (tree) · Subject & Area (ISO 3166-1 + controlled subject list) · Research Dossier · Knowledge Units (articles, concepts, terms, theories, models, reference data).
- **Stable identifiers, independent of position:** `MAK-XXX` nodes & research units · `MAD-0001` dossiers · `MAA-000001` articles · `MAC-000001` concepts · `MAT-000001` terms. Never reused; unchanged on rename/move; on merge the old code persists and redirects.
- **Classification card per node:** code, Arabic name + synonyms, English name + alternates, type/level, parent + relation type (genus–species / whole–part / instance), definition, scope, includes / excludes, knowledge links, area/subject values, placement justification, classification sources, linked dossiers, child articles, status (proposed / under review / approved / archived), activation (active / listed), version & dates, changelog.
- **12 classification rules** (independence, graded hierarchy, non-duplication, controlled overlap, research selectivity, productive linkage, historical evolution, field-vs-unit distinction, controlled multilingualism, conceptual documentation, independence from team, proof before creation).
- **Governance:** every tree change is a formal **Node Proposal** (12 fields) with a 6-step path. **Minor** (add L4/L5, synonym, definition refinement, link) → Knowledge-Engineering lead, notifying leadership. **Major** (create/merge/delete L1–L3, moves, new axis/unit, rule or code change) → Scientific Leadership. Nodes with material are **never deleted** — archived or merged with redirect. Tree releases: 0.1 → 0.2 → 0.3 → 1.0 (proposed June 2027). Periodic node review (annual proposed). Conflict-of-interest disclosure.
- **Articles:** level A–D, status, version, review dates; inherit default primary placement from dossier.

---

## 3. Corrections to the original brief (adopted)

1. Editor scope = **one or more tree subtrees**, enforced via the article's **primary placement**; cross-linked articles are read-only for out-of-scope editors.
2. Reviewer edits = **revision workflow**: draft revision over live version → submit → editor sees **side-by-side diff** → approve / request changes (with comments) / reject. Live article untouched until approval.
3. "Delete" = **archive (soft delete) + 301 redirect / tombstone**; hard delete is Super Admin only.
4. Roles are **permission bundles**; add **Knowledge Engineer** capability (tree + proposals).
5. Article feedback **routes to the editor(s) owning that subtree** (+ Super Admin sees all), triage inbox, **text-selection suggestions**.
6. Team page: **obfuscated/protected emails** or per-person contact form; display consent per member.
7. Editorial policy **canonical as HTML**, versioned, + downloadable PDF.
8. **Authors** are a separate entity from staff accounts (bio, affiliation, photo, ORCID).
9. **Dedicated search engine with Arabic normalization** (diacritics, alef/hamza, ة/ه, ى/ي) + English names & synonyms.
10. Newsletter = **double opt-in via provider**.

---

## 4. Additional features (beyond the brief)

**MVP:** authors + author pages · structured references library + "Cite this article" (Chicago/APA/MLA/BibTeX/RIS) · stable IDs + Arabic slugs · last-updated & last-reviewed dates · related articles · breadcrumbs from tree · **A–Z index (الفهرس الألفبائي)** · search autocomplete · print stylesheet & PDF export · SEO (JSON-LD `ScholarlyArticle`/`BreadcrumbList`/`DefinedTerm`, OG/Twitter, sitemap, RSS, canonical, redirects) · **WCAG 2.2 AA** + font-size/contrast controls · Turnstile + rate limiting · admin 2FA · audit log · privacy-friendly analytics · backups.

**Should-have (MVP if time allows):** KaTeX math + mhchem chemistry · media library with mandatory license/credit/alt · auto-numbered figures/tables · correction/errata notice · "cite this version" · scheduled publishing · stale-article review dashboard.

**Post-launch (unless content exists — see §1):** Concepts/Terms registries + inline glossary links · Dossiers & Research Units · Subject & Area axis browsing · cross-link graph view · Crossref DOIs · English UI.

---

## 5. Article page specification

### 5.1 From the reference (Arabica) — all replicated

1. **Header:** Arabic title + English title in parentheses; category breadcrumb chips (e.g. علوم وتكنولوجيا › الأحياء › النباتات); **author byline with hover bio card**; **meta strip** — digital identifier (DOI), last updated, total reading time.
2. **Action bar:** **Suggest edit** (modal: name, email, suggestion, auto-captured _selected text_; also "select text then comment"), **Cite** (modal + copy), **Share**.
3. **Lead figure** (SVG/raster) with caption.
4. **Infobox** key/value card (name, English name, narrower concept, scientific identifier linked to external authority e.g. MeSH, term coiner + year, scientific field, bulleted applications) — **template-driven per node type**.
5. **Sticky table of contents** (محتوى الصفحة) with anchors incl. Footnotes & References.
6. **Summary (الموجز)** with its own reading time + word count.
7. H2/H3 sections, ordered/unordered lists, italic Latin binomials.
8. **Inline numbered footnotes [n]** → popover with full citation + copy button ("✓ تم النسخ"), bidirectional back-links, Ibid./op. cit.
9. **Numbered tables** (الجدول 1) with bold title + source line.
10. **Footnotes section (الهوامش)**, then **alphabetized bibliography (المراجع)**, Chicago style.
11. Footer: about/methodology/editors links, category links, social, RSS; optional pre-release banner.
12. Full OG/Twitter meta, keywords, description.

### 5.2 Additions

Reading-progress bar + TOC scroll-spy · font-size/contrast controls · figure numbering + lightbox · **cross-links panel grouped by relation type** · related articles · level & review-status badges · "cite this version" · print/PDF · JSON-LD · discreet classification codes (MAA-000123 · MAK-ELS).

---

## 6. Tech stack

| Layer              | Choice                                                                                                                                                                                                                      |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| App                | **Next.js** (latest stable, App Router, TypeScript strict), SSG/ISR with on-demand revalidation                                                                                                                             |
| CMS / Admin / Auth | **Payload CMS 3** embedded in the Next.js app at `/admin`: drafts, versions, autosave, scheduled publish, version diff, field/doc-level access control (query constraints), Arabic admin with automatic RTL, Lexical editor |
| Database           | **PostgreSQL** (Neon) via Payload Postgres adapter (Drizzle); materialized path for subtree queries                                                                                                                         |
| Rich text          | Lexical + custom nodes: footnote, citation-ref, figure, captioned table, math (KaTeX), chem (mhchem), callout, video, gallery, glossary-term link, internal article link                                                    |
| Citations          | `citation-js` (CSL-JSON) References collection; DOI/BibTeX import                                                                                                                                                           |
| Search             | **Meilisearch Cloud**, synced via Payload hooks; Arabic normalization; facets                                                                                                                                               |
| UI                 | Tailwind CSS v4 (logical properties, RTL-first), shadcn/Radix primitives, brand tokens; designed with **impeccable**                                                                                                        |
| Fonts              | Arabic text face for long-form + UI face (final via impeccable)                                                                                                                                                             |
| Media              | **Cloudflare R2** (`@payloadcms/storage-s3`) + sharp; video via Bunny/Cloudflare Stream or YouTube embeds                                                                                                                   |
| Email              | **Resend** (transactional + audiences/newsletter double opt-in)                                                                                                                                                             |
| Anti-spam          | Cloudflare Turnstile + rate limiting                                                                                                                                                                                        |
| Package manager    | pnpm                                                                                                                                                                                                                        |
| Quality            | ESLint, Prettier, TypeScript strict, Vitest, Playwright E2E, axe, Lighthouse CI                                                                                                                                             |
| Ops                | GitHub Actions, Vercel preview deploys, Sentry, Umami/Plausible, uptime monitor                                                                                                                                             |

### Brand tokens

```js
colors: {
  brand: { DEFAULT: '#5C1D3A', dark: '#421429', light: '#7A284E', soft: '#FBF5F7', border: '#E8D5DD' },
  charcoal: '#1E1E24',
  slateBg: '#F8F9FA'
}
```

Logos: `assets/brand/` (see its README for variants).

---

## 7. Data model

- **Users** (staff): role, `scopeNodes[]`, `supervisor` (reviewer → editor), capabilities (e.g. knowledgeEngineer), 2FA, active.
- **Authors:** name (ar/en), title, affiliation, bio, photo, ORCID, private email.
- **ClassificationNodes:** `code` (immutable MAK-XXX), names ar/en + synonyms, level L1–L5, parent, parentRelationType, definition, scope, includes/excludes, justification, sources, status, activation, `path`, treeVersion; changelog.
- **NodeRelations:** from, to, type, note, date.
- **NodeProposals:** 12-field form, minor/major, 6-step workflow, decision + rationale.
- **Articles:** `MAA-######`, Arabic slug, title ar/en, **primaryNode**, crossLinkedNodes, authors[], summary, body (Lexical), infobox (template fields), leadMedia, references[], keywords, level A–D, featured (+order/expiry), reviewDueAt, SEO; **versions + drafts**; archived flag.
- **RevisionRequests:** article, version, submitter, assignedEditor, status, comments, diff.
- **References** (CSL-JSON) · **Media** (license, credit, alt, caption) · **Redirects**.
- **Feedback** (article, selectedText, message, contact, routedEditors, status) · **ContactMessages** · **NewsletterSubscribers**.
- **Globals/Pages:** Home, About (+ TeamMembers), EditorialPolicy (versioned + PDF), SiteSettings (contacts, socials).
- **AuditLog** · **TreeReleases**.
- **Conditional MVP / post-launch:** Concepts, Terms, Dossiers, ResearchUnits, AxisValues.

---

## 8. Permission matrix

| Action                           | Super Admin       | Editor (scoped)                      | Reviewer                           |
| -------------------------------- | ----------------- | ------------------------------------ | ---------------------------------- |
| Create / edit / publish articles | all               | in own subtrees (publishes directly) | drafts only, in supervisor's scope |
| Approve reviewer revisions       | ✓                 | own reviewers                        | ✗                                  |
| Archive articles                 | ✓ (+ hard delete) | in scope                             | ✗                                  |
| Upload media                     | ✓                 | ✓                                    | ✓ (pending)                        |
| Feature articles                 | ✓                 | in scope                             | ✗                                  |
| Manage users                     | all               | create/deactivate **own reviewers**  | ✗                                  |
| Tree changes                     | ✓ (major)         | submit proposals                     | submit proposals                   |
| Feedback inbox                   | all               | own scope                            | ✗                                  |
| Site pages / team / policy       | ✓                 | ✗                                    | ✗                                  |

Knowledge Engineer capability adds minor tree decisions + proposal queue. **All enforced server-side** in Payload access functions.

---

## 9. Public sitemap (Arabic routes)

`/` Home · `/التصنيف` knowledge classification tree + node pages · `/مقالة/[slug]` article (+ `/a/MAA-…` redirect) · `/بحث` search · `/الفهرس` A–Z · `/المؤلفون/[slug]` authors · `/عن-الموسوعة` about + team · `/السياسة-التحريرية` editorial policy · `/اتصل-بنا` contact · `/rss.xml` · `/sitemap.xml` (final route names confirmed in P0).

---

## 10. Engineering workflow

- **Branching:** GitHub Flow — protected `main` (always deployable → production); short-lived branches `feat/…`, `fix/…`, `chore/…`, `docs/…`; squash-merge via PR.
- **Commits:** Conventional Commits (`feat:`, `fix:`, `chore:` …). **No Claude/AI signature or co-author trailers.**
- **PRs:** template with summary, task IDs, test notes, screenshots; CI must pass; Vercel preview per PR.
- **CI (GitHub Actions):** install → typecheck → lint → unit tests → build → Playwright E2E (on PR) → Lighthouse/axe (key pages). Dependabot + CodeQL + secret scanning.
- **CD:** Vercel — preview per PR, production on merge to `main`; DB migrations run in pipeline before deploy; staging environment on Neon branch.
- **Reviews:** `/code-review` at end of each phase and before risky merges; `/security-review` for auth, access control, forms, uploads, and before launch.
- **Best-practice research:** look up current docs (Context7) / best practices before each new library or subsystem.
- **Context management:** Claude announces when a `/compact` is advisable (phase boundaries, after large research/reads).

---

## 11. Phases (high level — detail in TASKS.md)

0. Foundations & tooling (repo, GitHub, CI/CD, scaffold, infra accounts, `impeccable init`)
1. Data model & admin core (collections, RBAC, tree seed v0.1, 2FA, audit)
2. Scientific editor & editorial workflow (Lexical nodes, references, revisions + diff)
3. Public site (home, tree, article page, search, A–Z, authors, static pages)
4. Feedback & communications (feedback routing, contact, email, newsletter)
5. Hardening (SEO, performance, accessibility, E2E, security review, backups)
6. Launch (content import, domain, prod cutover, editor guide)
7. Post-launch (concepts/terms, dossiers, axes, graph view, DOIs, English UI)
