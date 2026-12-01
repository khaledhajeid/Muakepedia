# Muakepedia — موسوعة مُواكب عربي العلمية

Arabic scientific encyclopedia. Plan: `docs/PLAN.md` · Tasks: `docs/TASKS.md` · Classification reference: `docs/reference/classification-methodology.pdf` (منهجية التصنيف المعرفي وهندسة الشجرة الموسوعية). Brand assets: `assets/brand/`.

## Stack

Next.js (App Router, TS strict) + Payload CMS 3 (admin at `/admin`) · PostgreSQL (Neon) · Meilisearch · Cloudflare R2 · Resend · Tailwind v4 · pnpm · Vercel.

## Rules

- **Commits/PRs: never add Claude/AI signatures, "Generated with" lines, or `Co-Authored-By` trailers.**
- Conventional Commits; GitHub Flow — never commit directly to `main`; branch `type/<TASK-ID>-short-name`, PR, squash-merge.
- Update `docs/TASKS.md` status as tasks progress.
- Frontend/UI work uses the **impeccable** skill.
- Look up current docs (Context7) / best practices before adding a library or subsystem.
- Run `/code-review` at phase ends and before risky merges; `/security-review` for auth, access control, forms, uploads, and before launch.
- Tell the user when to `/compact` (phase boundaries, after heavy research).
- Arabic-only UI at launch, RTL-first (logical CSS properties); keep strings centralized (i18n-ready).
- Access control is enforced server-side in Payload access functions — never UI-only.
- Classification codes (`MAK-`, `MAA-`, `MAD-`, `MAC-`, `MAT-`) are immutable; nodes/articles with material are archived, never deleted.
