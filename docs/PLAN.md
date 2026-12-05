# Muakepedia — موسوعة مُواكب عربي العلمية

## Approved Architecture & Execution Plan

- **Status:** Approved — 2026-12-01
- **Public name (Arabic):** موسوعة مُواكب عربي العلمية (pronounced _Muwākib_, damma on the meem)
- **Latin/product name:** **Muakepedia**
- **Foundational references** (`docs/reference/`, all v0.1 drafts for approval):
  - Doc 1 `01-الإطار-النظري-…pdf` — «الإطار النظري للموسوعية البحثية الانتقائية» (theoretical framework, 2026-11-29) — see §2a
  - Doc 2 `02-السياسة-التحريرية-والعلمية.pdf` — «السياسة التحريرية والعلمية» (editorial & scientific policy, 2026-11-29); **wins over Doc 1 on editorial matters** — see §2a
  - Doc 3 `classification-methodology.pdf` — «منهجية التصنيف المعرفي وهندسة الشجرة الموسوعية» — see §2
- **Article page reference:** https://arabica.dohainstitute.org/pages/biochemical-antagonism.aspx
- **Task tracker:** [`docs/TASKS.md`](./TASKS.md)

---

## 1. Approved decisions

| Topic                                                    | Decision                                                                                                                                                                                                       |
| -------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Hosting                                                  | **Option A (managed):** Vercel + Neon Postgres + Cloudflare R2 + Meilisearch Cloud + Resend, Cloudflare DNS                                                                                                    |
| Name                                                     | **Muakepedia** (Latin); Arabic name above                                                                                                                                                                      |
| URL slugs                                                | **Arabic slugs** (e.g. `/مقالة/التضاد-البيوكيميائي`); stable ID route `/a/MAA-000123` redirects to canonical slug                                                                                              |
| Editor publishing                                        | Editors publish directly **within their permitted subtree** — no second approval, **but** never their own article and only once the level's minimum review is recorded (Doc 2 §3.1, §6.2)                      |
| Concepts/Terms (MAC/MAT), Dossiers (MAD), Research Units | **Lean Concepts/Terms and Dossiers are MVP** (Doc 2 §15.3 requires a working term base and one documented pilot dossier at launch; reverses P0-00 on 2026-12-05). Research Units + AxisValues stay post-launch |
| Content licence                                          | **CC BY-SA 4.0** on every article, term and dossier page (Doc 2 §8.5; decided 2026-12-05)                                                                                                                      |
| UI language                                              | **Arabic only at launch** (codebase kept i18n-ready, no English UI shipped)                                                                                                                                    |
| Frontend design                                          | **impeccable** skill, starting with `impeccable init`                                                                                                                                                          |
| Commits                                                  | **No AI/Claude signature or co-author lines** in commits or PRs                                                                                                                                                |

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

## 2a. Foundational Docs 1–2 — what the site must support

Doc 1 is the model (why and what); Doc 2 is the binding rules (how). Values the docs mark «مقترح/يقترح» are calibrated after the pilot dossier, so they are **settings, not code** (global `EditorialStandards`).

- **Model — Selective Research Encyclopedism:** the **research dossier (MAD)** is the unit of production, not the article. No article production before its dossier is approved (except declared tests). Each article belongs to **one primary dossier** (+ cross-references) and **one primary tree placement**. Dossier = 7 sections (rationale, scope, scientific map, research questions, terminology map, encyclopedic plan, production plan); lifecycle proposed → approved for selection → building → approved for production → in production → complete (v1.0) → updating; the two «approved» states are gates decided by leadership.
- **Selection:** 6 weighted criteria (scientific importance 20, Arabic knowledge need 20, novelty 15, terminology value 20, research feasibility 15, media/educational potential 10); ≥2 independent assessors score 1–5 with reasons; weighted score /100; suggested threshold 65 with no criterion < 2; every decision (incl. rejections and alternatives considered) kept in a selection-decision record with COI disclosures; summaries published.
- **Article levels** (not length): **A** تأصيلي رئيسي (foundational) · **B** تخصصي (specialised) · **C** فرعي (sub-topic) · **D** مصطلحي/مرجعي (terminology/reference). Per level: minimum references (A 10 mostly tier 1 · B 6 half tier 1 · C 3 with ≥1 tier 1 · D 1 for the definition + one per Arabic equivalent), minimum review (A editorial + external expert peer review · B + specialist review · C + independent internal review · D double terminology check), review interval (A/B 12 months, C 18, D on trigger + annual sample), minimum sections (Doc 2 table 12), planning weight (5/3/2/1).
- **Statuses** (public): draft · in editing · in peer review · approved · published · under revision · archived/withdrawn. **Truthfulness rule** (Doc 2 §15): nothing is labelled «محكّم» / «معتمد علميًا» / «موثّق» unless that review really happened; each item shows the review it actually had.
- **Sources:** tier 1 (peer-reviewed, official standards, academic books) · tier 2 (reviews, specialised encyclopedias, refereed proceedings) · tier 3 (science journalism, institution sites; context only) · not acceptable (anonymous sites, social media, unverifiable AI output). General encyclopedias are never sources. **Citation style APA 7 adapted for Arabic** (replaces Chicago from the Arabica reference). Web sources carry an access date and, when critical, an archived copy.
- **Terminology — the "heart" of the encyclopedia:** concept-oriented (ISO 704/1087; TBX-style concept → terms). Concepts and terms are **independent records**, never just words in articles; one record per sense. Term card (Doc 1 table 9): ID, Arabic term, original term, abbreviation, field, definition, context, source, coiner (with source only), synonyms, related terms, editorial status, review date — with a proposed SKOS / Dublin Core mapping. Two independent axes: category (stable · renewing · unstable in Arabic · new/proposed) and status (documented · under verification · proposed · disputed). Rules: «جديد» only with a documented search protocol; proposed Arabic equivalents labelled «مقترح»; academy/ALECSO decisions cited; full history of definitions and equivalents kept (terminological evolution log).
- **Versioning & corrections:** every item has version, publish date, last-review date and changelog. Minor fix → same major version + new review date; **substantial correction → new version number + visible correction notice with reason**; previous versions kept. **Withdrawal** (COPE): the item is not deleted; its page shows the withdrawal, reason and date.
- **Ethics & roles:** authorship per ICMJE (4 criteria), contributors per CRediT; COI disclosure by authors, editors, reviewers and assessors (Doc 2 Appendix C); AI tools are never authors, use disclosed internally and publicly when substantial, every AI-assisted reference verified by hand. **Nobody approves their own work.** Reviewer identity always hidden from the author; reviewer reports (Appendix B) kept confidentially. Pre-publish **16-item quality checklist** (Appendix A) signed by the scientific editor and stored with the item; quarterly sample audit after publication.
- **Per-item public metadata** (Doc 2 §10): stable ID, level, dossier, authors, scientific editor, reviewers (with consent), actual review status, dates, version + changelog, references, related terms, upper/lower articles, COI/AI disclosures, licence, suggested citation, feedback/correction channel.
- **Style rules affecting UI:** Western digits 0–9 (format with `ar-u-nu-latn`, never Eastern Arabic digits), SI units, Gregorian dates first (Hijri only where historically needed), numbered figures/tables with sources and alt text.
- **Media & education** (podcast, workshops, explainers) are part of each dossier's cycle but always labelled «محتوى تثقيفي» and never count as encyclopedic sources — post-launch (P7-07).
- **Timeline in Doc 1 §13.3:** phase 1 to **launch 2027-01-01** (method, tree, site, content base, first pilot); phase 2 Jan–Mar 2027 (multiple dossiers, term base, researcher network, media); phase 3 Apr–Jun 2027 (towards 1,000 items, quality first). **Quality-first rule:** the 1,000 target never overrides the quality system.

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

**Now MVP (required by Doc 2):** correction notices + version numbers · "cite this version" · stale-article review dashboard (review intervals per level) · pre-publish quality checklist · review-status badges · withdrawal notices · lean Concepts/Terms + Dossiers.

**Should-have (MVP if time allows):** KaTeX math + mhchem chemistry · media library with mandatory license/credit/alt · auto-numbered figures/tables · scheduled publishing.

**Post-launch:** Research Units · terminology export (SKOS/TBX) · media & education layer · Subject & Area axis browsing · cross-link graph view · Crossref DOIs · English UI.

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

**From Doc 2 §10 (binding):** version number + changelog + correction notices · dossier link · upper/lower articles · linked terms · scientific editor and (consenting) reviewers · actual review level · COI and AI-use disclosures · licence · suggested citation (APA 7) · feedback/correction channel. Citations render **author–date (APA 7)**; numbered notes are for content notes only, so §5.1 items 8 and 10 adapt accordingly.

---

## 6. Tech stack

| Layer              | Choice                                                                                                                                                                                                                      |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| App                | **Next.js** (latest stable, App Router, TypeScript strict), SSG/ISR with on-demand revalidation                                                                                                                             |
| CMS / Admin / Auth | **Payload CMS 3** embedded in the Next.js app at `/admin`: drafts, versions, autosave, scheduled publish, version diff, field/doc-level access control (query constraints), Arabic admin with automatic RTL, Lexical editor |
| Database           | **PostgreSQL** (Neon) via Payload Postgres adapter (Drizzle); materialized path for subtree queries                                                                                                                         |
| Rich text          | Lexical + custom nodes: footnote, citation-ref, figure, captioned table, math (KaTeX), chem (mhchem), callout, video, gallery, glossary-term link, internal article link                                                    |
| Citations          | `citation-js` (CSL-JSON) References collection; DOI/BibTeX import; **APA 7 (adapted for Arabic) is the house style** (Doc 2 §5.2)                                                                                           |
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
- **Articles:** `MAA-######`, Arabic slug, title ar/en, **primaryNode**, crossLinkedNodes, **primaryDossier** (+ related dossiers), authors[], scientificEditor, reviewers (consent flag), summary, body (Lexical), infobox (template fields), leadMedia, references[], keywords, level A–D, editorialStage, declared review level, version `major.minor` + changelog + correction notices, quality checklist per version, COI / AI-use disclosures, licence, featured (+order/expiry), lastReviewedAt, reviewDueAt (from level), SEO; **versions + drafts**; archived flag; withdrawal (notice, reason, date).
- **ArticleRelations:** broader / narrower / related between articles.
- **ReviewReports** (confidential; Doc 2 Appendix B) · **EditorialDecisions** (exceptions, complaints, withdrawals) · global **EditorialStandards** (per-level minimums, intervals, weights, selection thresholds).
- **Concepts (MAC)** · **Terms (MAT)** (lean MVP, §2a) · **Dossiers (MAD)** with selection assessments and decision record.
- **RevisionRequests:** article, version, submitter, assignedEditor, status, comments, diff.
- **References** (CSL-JSON) · **Media** (license, credit, alt, caption) · **Redirects**.
- **Feedback** (article, selectedText, message, contact, routedEditors, status) · **ContactMessages** · **NewsletterSubscribers**.
- **Globals/Pages:** Home, About (+ TeamMembers), EditorialPolicy (versioned + PDF), SiteSettings (contacts, socials).
- **AuditLog** · **TreeReleases**.
- **Post-launch:** ResearchUnits, AxisValues.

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

Knowledge Engineer capability adds minor tree decisions + proposal queue. **Terminologist** capability (Doc 2 terminology officer) approves term-record statuses; «موثّق» needs a second checker. **No one approves an article they authored** (Doc 2 §3.1), and publishing needs the level's minimum recorded review or a logged, labelled exception. Dossier selection and production gates: Super Admin (scientific leadership). **All enforced server-side** in Payload access functions.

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
7. Post-launch (research units, terminology export, media & education layer, axes, graph view, DOIs, English UI)

**Dates (Doc 1 §13.3):** launch target **2027-01-01**; Phase 2 of the encyclopedia Jan–Mar 2027; Phase 3 Apr–Jun 2027. Owner decision (2026-12-05): keep the date for now and postpone if it becomes clear near the date that the launch scope won't be ready.
