# Muakepedia — Task Tracker

Legend: `[ ]` todo · `[~]` in progress · `[x]` done · `[-]` dropped/deferred
Each task ID is referenced in branch names and PR titles (e.g. `feat/P1-04-access-control`).
🔍 = run `/code-review` · 🛡 = run `/security-review` · 📚 = research best practice / Context7 first · 🗜 = good point to `/compact`

Plan: [`docs/PLAN.md`](./PLAN.md)

---

## Phase 0 — Foundations & Tooling

- [x] **P0-00** Confirm with project owner: do Concepts/Terms (MAC/MAT), Dossiers (MAD) and Research Units content already exist? → **No (2026-12-01): deferred to Phase 7; P2b dropped from MVP**
- [-] **P0-01** Confirm production domain (and staging subdomain) — _deferred by owner; required before P6-03. Interim: https://muakepedia.vercel.app_
- [x] **P0-02** `git init` (branch `main`), `.gitignore`, `CLAUDE.md`, `docs/PLAN.md`, `docs/TASKS.md`
- [x] **P0-03** Create GitHub repository (`khaledhajeid/Muakepedia`, **public** since 2026-12-01), push `main`
- [x] **P0-04** GitHub hygiene: branch protection on `main` (PR required, status checks, linear history, no force-push), squash-merge only, auto-delete branches — _rulesets `protect-main` (PR, linear, squash, CodeQL high+, required CI checks, up-to-date branch) + `protect-release-tags`_
- [x] **P0-05** Repo templates: PR template, issue templates (bug / feature / task), `CODEOWNERS`, `CONTRIBUTING.md` (branching + Conventional Commits)
- [x] **P0-06** 📚 Scaffold Next.js + Payload 3 (latest stable) with pnpm, TypeScript strict, Postgres adapter — _Payload 3.94.2, Next 16.4.6, React 19.2, pnpm 11, Node 24 LTS; local Postgres 17 via compose_
- [x] **P0-07** Tooling: ESLint, Prettier, lint-staged + Husky, commitlint (Conventional Commits), EditorConfig, `.nvmrc` — _pre-commit: lint-staged + gitleaks (if installed); commit-msg: commitlint_
- [x] **P0-08** Local dev: Docker Compose (Postgres + Meilisearch), `.env.example`, seed script skeleton, README quick-start — _Postgres 17, Meilisearch v1.59; `pnpm services:up`, `pnpm seed`_
- [x] **P0-09** Testing setup: Vitest (unit/integration), Playwright (E2E), axe-core — _Vitest projects `unit` + `int` (real Postgres); Playwright desktop + mobile, `expectNoA11yViolations` helper (WCAG 2.2 AA), a11y gate enabled at P0-15_
- [x] **P0-10** 📚 GitHub Actions CI: typecheck → lint → test → build; Playwright on PR; caching — _jobs `checks` + `test` (Postgres service, migrate, migration-drift check, int, build, E2E); SHA-pinned actions; initial migration added_
- [x] **P0-11** Dependabot, CodeQL, secret scanning, `SECURITY.md` — _repo public (2026-12-01): secret scanning + push protection, private vulnerability reporting, Dependabot alerts/security updates + grouped version updates, CodeQL default setup (extended), read-only Actions token, fork-PR approval, tag ruleset, CoC, labels_
- [~] **P0-12** Infra accounts & envs (owner already has Vercel + Cloudflare; create others when needed) — _done: Vercel project + Neon (Vercel Marketplace, free); rest pending_: Vercel project (preview + prod), Neon (prod + staging branch), Cloudflare R2 bucket, Meilisearch Cloud, Resend, Sentry, Cloudflare Turnstile, analytics (Umami/Plausible)
- [x] **P0-13** Vercel ↔ GitHub: preview deploy per PR, prod on `main`; migrations step in pipeline — _`vercel-build` runs `payload migrate`; Neon (fra1) connected, per-preview DB branches on, production on main branch_
- [x] **P0-14** **`impeccable init`** — product context captured in `PRODUCT.md` (readers, positioning, constraints, brand commitments); visual world + `DESIGN.md` are created in P0-15 via impeccable new-work
- [x] **P0-15** Tailwind v4 + design tokens + RTL-first base (`dir="rtl"`, `lang="ar"`, logical properties), Arabic fonts self-hosted via `next/font` — _world "Critical Edition Apparatus" (DESIGN.md + `.impeccable/design.json`); Tailwind 4.3 tokens, light + dark (system + toggle); Amiri + Noto Sans Arabic; home + `/بحث` placeholder; Arabic URLs via rewrites (vercel/next.js#10084); axe gate on_
- [x] **P0-16** 🔍 Phase-0 review → 🗜 — _8 findings: Users access closed to signed-in staff (interim until P1-02), theme-color follows the toggle, metadataBase Vercel fallback, seed prod guard, admin E2E skips remote, logo preload, Node test; Media uploads on Vercel deferred to P1-10 (R2)_

## Phase 1 — Data Model & Admin Core

- [x] **P1-01** 📚 Payload config: Arabic admin i18n (RTL), admin branding (logo, colors), localization off (Arabic-only, i18n-ready structure) — _`supportedLanguages: { ar }` (RTL automatic), brand Logo/Icon graphics, Noto Sans Arabic via provider, charcoal-tinted neutrals + maroon primary in `custom.scss`, Arabic collection labels, admin strings in `src/i18n/ar.ts`_
- [x] **P1-02** `Users` collection: roles (superAdmin / editor / reviewer), `scopeNodes[]`, `supervisor`, capabilities (`knowledgeEngineer`), active flag — _roles, supervisor, capabilities, active + name; server-side access matrix (`src/access/roles.ts`, integration-tested); editor-created accounts forced to own reviewers; deactivated accounts blocked at login and on every request; last active Super Admin protected; first user forced to Super Admin; migration promotes pre-existing accounts. **`scopeNodes[]` moves to P1-05** (needs ClassificationNodes)_
- [x] **P1-03** 📚 Admin 2FA (TOTP) + strong password policy + login rate-limit + session settings — _`payload-totp` 3.0.7 with `forceSetup` (enforced in every access check, not just the UI; Media public read exempt), `src/proxy.ts` for its path header; Super-Admin “reset 2FA” action + `pnpm reset-totp <email>` break-glass; password policy (≥12, ≤128, no email/site name, common/repetitive blocked) via a virtual `password` override so reset-password is covered; 5 attempts → 15-min lock for passwords and codes; 4-h revocable sessions, Lax/secure cookies. Per-IP limits at the edge (Vercel WAF) left for launch hardening_
- [x] **P1-04** Access-control library: `isSuperAdmin`, `inEditorScope(node)`, `reviewerOfEditor`, subtree check via materialized path — unit-tested matrix — _`src/access/scope.ts`: node path format `/3/17/42/` (ancestor-or-self ids; P1-05 must store it), `inSubtree`/`inScope` and the matching `scopeWhere` DB filter (`contains '/id/'`), `resolveScope` (reviewers inherit their active editor's roots, cached per request), `scopedAccess`; `src/access/matrix.ts`: PLAN §8 as `can(user, action, ctx)`; 130 table-driven unit cases incl. id-boundary paths (3 vs 33/13) and filter ≡ in-memory parity. DB-level scope tests land with ClassificationNodes (P1-05)_
- [x] **P1-05** (+ `Users.scopeNodes[]` relationship, deferred from P1-02) `ClassificationNodes` collection (full card fields, immutable `code`, level L1–L5, parent + relation type, path, status, activation) + validation of PDF rules (code format, no duplicates, level consistency) — _full §10 card (names + synonyms/alternates, definition + source, scope, includes/excludes, justification, sources, status, activation, treeVersion); `MAK-XXX` normalized, unique, immutable even with access overridden; graded hierarchy (L1 rootless, parent exactly one level up, typed relation, never under an archived node); no re-levelling or archiving a node with live branches, no deleting one with branches; duplicate names caught after Arabic normalization (`src/lib/arabicNormalize.ts`) against names and synonyms; `path` derived on create and rewritten for the whole subtree on a move; access per PLAN §8/Table 19 via `can()`: Super Admin major, knowledge engineer L4/L5 only (moves/re-levels ignored), editors/reviewers read-only, public sees approved/archived; `Users.scopeNodes` (Super Admin only, editors only, cleared on role change); 27 DB-level integration tests incl. scope library on real rows; /security-review (incl. P1-04 library): no findings ≥8. Follow-ups: archived scope roots still grant scope (harmless while archiving requires archived branches); knowledge engineer acts tree-wide per PLAN §1. Knowledge links → P1-06; changelog/versions and a retired-code registry (codes of hard-deleted nodes) → P1-07_
- [x] **P1-06** `NodeRelations` collection (6 relation types) + integrity rules — _from/to/type/note/date (Table 17), six types of Table 8 (sub-properties of skos:related); integrity: no self-links, no links restating the hierarchy (ancestor/descendant), no new links to archived nodes, no duplicates and no reversed duplicate for thematic/associative/foundational, ends fixed after creation; nodes with links cannot be deleted; minor tree change → knowledge engineer or Super Admin; public sees links between approved nodes only; node card shows outgoing/incoming links (join fields); shared tree access moved to `src/access/tree.ts`; 10 integration + 5 unit tests; /security-review: no findings ≥8 (join fields filtered by link read access, covered by a public-card test)_
- [x] **P1-07** `NodeChangeLog` + `TreeReleases` — _`node-changes` (Table 17: entity, release, change type, date, approver, reason + field-level diff) written by node and link hooks in the same transaction: created / updated / moved / statusChanged / archived / deleted and linkAdded / linkUpdated / linkRemoved, no-op saves skipped; optional `changeReason` (virtual, never stored on the card) on nodes and links; append-only (no API create/edit/delete, Super Admin included); keeps the node code as text, so it is also the **retired-code register** (a deleted node's code is refused forever); staff-only (public node cards show no history); node card "سجل التغييرات" tab. `tree-releases` (§13.2–13.3, Table 20): `major.minor` numbers, unique, immutable, strictly increasing; one open draft at a time collecting new entries and adopting loose ones; publishing requires the public summary, stamps the date and freezes it (no reopen, no delete; summary wording stays correctable); public reads published releases only; Super Admin only. Shared int-test helper `tests/helpers/tree.ts` (unique codes + cleanup that also forgets test codes from the log). Note for P1-08: the int suite expects no open draft in the test DB_
- [x] **P1-08** Seed **tree v0.1 from PDF**: 7 domains, 23 fields, relations table 13, statuses/activation — _data in `src/tree/v01.ts` (Table 9 domains with their boundaries as scope; §6.1–6.7 fields with definitions, MAK-TCE an L3 under MAK-EEE; the §10.1 filled card for MAK-NUR; §6 notes as justifications; LIN carries «الدراسات اللغوية» per ق-3; Table 13's 14 links with notes), all `proposed`, parent relation genus–species, activation from the §6 tables (a domain is active when one of its fields is, so only MAK-ELS is listed), unit-tested against the tree rules. `seedTreeV01` creates it through the collections in one transaction (every rule and change-log entry applies; 44 entries) and opens **release 0.1 as a draft** when the database has no release; it only writes when no v0.1 code exists or ever existed, so it never re-seeds over editors' work. `pnpm seed:tree` runs in **`vercel-build` after the migrations (production included)** and in CI before the int suite; `pnpm seed` calls it too. Test helpers never issue v0.1 codes, and the release spec sets the open 0.1 draft aside while it runs, so the suite coexists with the real tree. Publishing 0.1 (summary drafted) is the leadership's call once entries are approved_
- [x] **P1-09** `Authors` collection — _separate from staff accounts (PLAN §3.8): Arabic/English names, academic title, affiliation, short bio, photo (Media images), ORCID (bare iD or orcid.org URL, MOD 11-2 checksum, unique), private email (field readable only by 2FA-verified staff; the public cannot read or filter on it). Arabic slug for `/المؤلفون/[slug]` from the Arabic name (shared `src/lib/slug.ts`: diacritics/tatweel/punctuation out, spelling kept), numbered for namesakes, editable but refused when taken, kept through renames, regenerated when cleared; `nameKey` (folded name) for A–Z order and search. Public read; editors + Super Admin create/edit (2FA); reviewers read only; delete Super Admin only.; deletion refused while an article credits them (P1-12)_
- [x] **P1-10** `Media` collection (⚠ uploads fail on Vercel until this lands — read-only FS): R2 storage, sharp sizes, mandatory alt/credit/license, reviewer uploads pending — _`@payloadcms/storage-s3` on R2 when `R2_BUCKET` is set (disk otherwise), direct browser uploads past Vercel's 4.5 MB limit, public R2 URLs under `media/`; raster only (no SVG), 20 MB cap; original capped at 2560 px + `thumbnail`/`card`/`feature` WebP + `og` 1200×630; required alt, credit, license (6 options), optional caption and http(s) source link; reviewer uploads forced `pending`, hidden from readers until an editor approves, editable/withdrawable by their uploader only while pending; `uploadedBy` stamped and staff-only; direct-upload signing restricted to the accepted image types (security review). Setup steps in [`docs/OPERATIONS.md`](OPERATIONS.md). **Needs the R2 bucket + Vercel env vars before uploads work in production**_
- [x] **P1-11** `References` collection (CSL-JSON) — _structured fields for 12 CSL types (book, chapter, journal/conference/newspaper/magazine articles, thesis, report, encyclopedia entry, webpage, dataset, manuscript); contributors as people or organizations with author/editor/translator roles; year/month/day checked against the calendar; publication details shown per type and required where a type is cited by them (e.g. journal title, webpage URL). Hook derives the CSL-JSON item (`csl`, id added on read), an admin label and a folded sort key (`src/lib/csl.ts`). DOI normalized (bare, lower-case) and unique; ISBN-10/13 and ISSN check digits validated; http(s) links only. Public read; any active staff member adds, reviewers edit only their own, editors + Super Admin edit/delete any (2FA); creator recorded, hidden from the public. Admin: LTR identifier inputs. Deletion refused while an article cites them (P1-12); DOI/BibTeX import and citation-js rendering are P2-09_
- [x] **P1-12** `Articles` collection: `MAA-######` generator, Arabic slug (auto + editable, unique), primaryNode, crossLinks, authors, summary, body placeholder, infobox, level A–D, featured (+order/expiry), reviewDueAt, SEO, archived; **versions + drafts + autosave + schedulePublish** — _`MAA-` codes from the Postgres sequence `articles_code_seq` (never reused, gaps allowed, can't be set or changed by hand; resynced past the highest code when schema push drops it in development). Arabic slug follows the title until first publication unless set by hand, then stays fixed; unique against published rows and latest drafts; regenerated when cleared. Fields: Arabic/English title, summary, lead image (approved images only), Lexical body (custom nodes come later), infobox label/value rows, primary node (approved nodes) + knowledge links (node + the six link types + note; no repeats, never the primary node), keywords, authors, references, level A–D (labels to be defined by the editorial policy), featured + order + until, last reviewed / next review dates, archived, SEO group; derived `publishedAt` (first publication), `titleKey`, `createdBy` (staff-only). Versions (100 per doc), drafts with 2 s autosave, scheduled publish/unpublish through Payload jobs: a Vercel Schedule calls `/api/payload-jobs/run` every 15 min, allowed for `CRON_SECRET` or a 2FA Super Admin (docs/OPERATIONS.md). Readers see only published, unarchived rows, never unpublished draft changes. Interim access, refined in P1-13: Super Admin anywhere; editors create, and edit articles placed in their subtrees (placement checked whenever it changes) plus their own drafts not yet placed; reviewers read only; hard delete Super Admin only. Writes require 2FA sessions, except trusted server calls (so the scheduled job can act as the editor who scheduled it). Delete protection: authors, references, media (lead/SEO image) and tree nodes (placement or link) that an article's published row or latest draft uses can't be deleted. Admin: fixed a ~10,000 px sideways scroll in RTL edit views caused by the rich-text editor's hidden popups_
- [x] **P1-13** Article access rules: editors publish in scope; reviewers draft-only in supervisor scope; archive instead of delete; Super Admin hard delete — _Editors create, edit, publish/unpublish, archive and feature articles in their subtrees; reviewers create and edit drafts in their supervising editor's scope only (no supervisor scope, no articles): Publish/Schedule are refused for them at the access level (hidden in the admin), any write to the live row (unpublish, non-draft save, restoring a version over it) is refused, and archive/feature fields are read-only for them. Their drafts sit over the live version until an editor publishes them (review UI in P2-11/12). A status-only publish (scheduled job, list-view bulk Publish, bare API call) is refused when a reviewer saved the latest draft (`lastEditedBy` per version), so an editor must open and publish what they reviewed. Scope follows the published placement **or** the latest draft's (`latestNode`, mirrored onto the main row on every save, backfilled by the migration), so colleagues sharing a subtree and a reviewer's supervisor can reach unpublished drafts, and a draft moved into a subtree reaches its editors; publishing still checks the publisher's scope. Archiving (editors, in scope) hides the article from readers once published and keeps its code; hard delete stays Super Admin only. Integration tests for each rule and an E2E check that reviewers get no Publish_
- [x] **P1-14** `Redirects` collection + auto-redirect on slug change/archive/merge — _`redirects` (old path → article, node or site path; reason manual/slug change): when a save changes the slug on the live row of an article that has been public, the old address is recorded pointing at the article (followed to its current slug at visit time, so renames never chain; draft-only slug changes and never-public slugs record nothing); publishing a slug removes any redirect from that address (the live article wins). Archive/merge need no rows: `Articles.mergedInto` (editors in scope, archived only, a live article other than itself, dropped on unarchive) and `ClassificationNodes.mergedInto` (Super Admin, archived only, an approved node outside its subtree, logged as a new `merged` change type). Resolver `src/lib/redirects.ts` for the public pages: `resolveArticleSlug` (article / permanent redirect / gone 410 tombstone / not found), `resolveArticleCode` (`/a/MAA-…`), `resolveNodeCode` (archived cards still render; merged codes redirect), `resolvePath` (hand-made rows, path chains followed, loops end as not found); never reveals unpublished articles or unapproved nodes. Paths decoded/NFC in `src/lib/publicPaths.ts` (also the one place for public URL shapes); hand-made rows are site paths only (no scheme, host, `//`, backslash, query, dot segments, `/admin`/`/api`/`/_next`), never a live article's address, never to themselves. Staff read; Super Admin edits (2FA). /security-review: no findings ≥8 (stored target paths re-checked on read as defence in depth). Wiring into routes lands with the pages (P3-05, P3-04, P3-19)_
- [x] **P1-15** Editor-managed reviewer accounts: editor creates reviewer (auto-linked to self), invite email to set password, deactivate — _editors add reviewers only by invite ("دعوة حساب جديد" above the users list; `POST /api/users/invite`): the account gets a random password nobody knows and its owner sets their own from a 7-day link to the admin's reset page (`src/auth/invite.ts`); Super Admin can also invite editors; "إعادة إرسال الدعوة" on the account page issues a new link and kills the old one (Super Admin: any other active account; editor: own active reviewers); editors can no longer create accounts with a password, and the change-password control is hidden on accounts that aren't yours; deactivating cancels a pending link; links are built from `NEXT_PUBLIC_SERVER_URL`, never the request Host; Resend adapter (`RESEND_API_KEY`, `EMAIL_FROM_ADDRESS`, docs/OPERATIONS.md) with Arabic RTL invite and reset emails; the account is kept if the email fails, so it can be resent; a deactivated account gets no reset email and can't use a reset link; password field writable only by owner or Super Admin. Integration + E2E tested. 🛡 security review: no findings ≥ 8; applied the inactive-reset refusal and the id-safe password check from its notes_
- [ ] **P1-16** `AuditLog` (hooks on all admin create/update/delete/publish/login)
- [ ] **P1-17** Globals: SiteSettings (contacts, socials), Home config, About + TeamMembers, EditorialPolicy (versioned + PDF)
- [ ] **P1-18** Integration tests for full permission matrix (PLAN §8)
- [ ] **P1-19** 🔍 + 🛡 Phase-1 review (auth & access control) → 🗜

## Phase 2 — Scientific Editor & Editorial Workflow

- [ ] **P2-01** 📚 Lexical editor config: headings, lists, links, RTL defaults, paste cleanup (Word/Google Docs)
- [ ] **P2-02** Inline **footnote** node (content + optional reference link), auto-numbering, Ibid./op. cit. support
- [ ] **P2-03** **Citation-ref** inline node → References collection
- [ ] **P2-04** **Figure** block (media, caption, auto-number, credit)
- [ ] **P2-05** **Captioned table** block (title, rows, source line, auto-number)
- [ ] **P2-06** **Math** (KaTeX inline/block) + **chemistry** (mhchem)
- [ ] **P2-07** Callout, video embed, gallery, internal-article link, external authority link
- [ ] **P2-08** Infobox templates per node type (configurable key/value schemas)
- [ ] **P2-09** 📚 References import: DOI lookup (Crossref API), BibTeX/RIS paste; Chicago rendering via citation-js
- [ ] **P2-10** Lexical → React renderer for public site (all custom nodes) + unit tests
- [ ] **P2-11** `RevisionRequests`: reviewer submits draft → assigned editor queue
- [ ] **P2-12** Revision review UI: side-by-side diff, comments, approve (publish) / request changes / reject; notifications (email + admin badge)
- [ ] **P2-13** Admin dashboard widgets: my queue, pending revisions, feedback count, stale articles (review due), recent activity
- [ ] **P2-14** Node Proposal workflow (12-field form, minor/major routing, 6 steps, decision + changelog)
- [ ] **P2-15** Live preview of draft article in admin
- [ ] **P2-16** 🔍 Phase-2 review → 🗜
- [-] **P2b** _(dropped — no existing content per P0-00; see P7-01/P7-02)_ Concepts (MAC), Terms (MAT), Dossiers (MAD), Research Units, AxisValues + inline glossary-term node

## Phase 3 — Public Site (impeccable for all UI)

- [ ] **P3-01** impeccable: layout shell — header (logo, nav, search), RTL footer (socials, page links, newsletter, phone, email)
- [ ] **P3-02** **Home**: intro/hero, search, 7 domains, featured articles, latest articles, A–Z teaser, newsletter
- [ ] **P3-03** **Knowledge classification** page: expandable L1–L5 tree with codes, counts, in-tree filter, keyboard accessible
- [ ] **P3-04** Classification node page: card (definition, scope, includes/excludes, typed links), child nodes, articles
- [ ] **P3-05** **Article page** — header, breadcrumbs, byline + bio hover card, meta strip (ID, updated, reading time)
- [ ] **P3-06** Article — action bar: suggest-edit modal (with selected text), cite modal (Chicago/APA/MLA/BibTeX/RIS + copy), share
- [ ] **P3-07** Article — lead figure, infobox, summary block (reading time + word count)
- [ ] **P3-08** Article — sticky TOC + scroll-spy, reading-progress bar
- [ ] **P3-09** Article — footnote popovers w/ copy, back-links, Footnotes + References sections
- [ ] **P3-10** Article — cross-links panel by relation type, related articles, level/review badges, codes, "cite this version"
- [ ] **P3-11** Article — font-size/contrast controls, print stylesheet, PDF export
- [ ] **P3-12** 📚 Meilisearch: index schema, Arabic normalization/synonyms, sync hooks, reindex script
- [ ] **P3-13** Search page (facets: domain, field, level) + header autocomplete
- [ ] **P3-14** A–Z index page (Arabic alphabet)
- [ ] **P3-15** Author pages
- [ ] **P3-16** About page + team grid (protected emails)
- [ ] **P3-17** Editorial policy page (HTML + PDF download + version)
- [ ] **P3-18** Contact page (form + official email/phone)
- [ ] **P3-19** 404/500 pages with search; archived-article tombstone
- [ ] **P3-20** ISR + on-demand revalidation on publish
- [ ] **P3-21** impeccable critique/polish pass across all pages 🔍 → 🗜

## Phase 4 — Feedback & Communications

- [ ] **P4-01** Feedback endpoint: validation (zod), Turnstile, rate limit, routing to scope editors
- [ ] **P4-02** Feedback inbox in admin (statuses, assignment, notes)
- [ ] **P4-03** Contact endpoint + `ContactMessages` inbox + auto-reply
- [ ] **P4-04** 📚 Resend: transactional templates (Arabic RTL email), invite, notifications
- [ ] **P4-05** Newsletter: double opt-in via Resend Audiences, unsubscribe
- [ ] **P4-06** 🛡 Forms & email security review

## Phase 5 — Hardening

- [ ] **P5-01** SEO: metadata API, JSON-LD (ScholarlyArticle, BreadcrumbList, DefinedTerm, Organization), OG images, sitemap, RSS, robots, canonical
- [ ] **P5-02** Performance budgets + Lighthouse CI (LCP, CLS, INP), image/font optimization
- [ ] **P5-03** Accessibility WCAG 2.2 AA audit (axe + manual screen reader in Arabic)
- [ ] **P5-04** Playwright E2E for every role path (super admin, editor, reviewer, public)
- [ ] **P5-05** Security headers (CSP, HSTS, etc.), dependency audit, upload validation
- [ ] **P5-06** Backups: Neon PITR verified + nightly `pg_dump` to R2 + restore drill
- [ ] **P5-07** Sentry, uptime monitor, analytics wired
- [ ] **P5-08** 🔍 full review + 🛡 full security review → 🗜

## Phase 6 — Launch

- [ ] **P6-01** Content import tooling (articles/authors/references from existing sources)
- [ ] **P6-02** Create real admin accounts, scopes, reviewers
- [ ] **P6-03** Domain + DNS (Cloudflare) + Vercel production
- [ ] **P6-04** Staging UAT with editors; fix list
- [ ] **P6-05** Editor & reviewer guide (Arabic)
- [ ] **P6-06** Go-live + post-launch monitoring

## Phase 7 — Post-launch

- [ ] **P7-01** Concepts/Terms registries (if not in MVP)
- [ ] **P7-02** Dossiers & Research Units (if not in MVP)
- [ ] **P7-03** Subject & Area axis browsing (ISO 3166-1)
- [ ] **P7-04** Cross-link graph view
- [ ] **P7-05** Crossref DOI registration
- [ ] **P7-06** English UI
