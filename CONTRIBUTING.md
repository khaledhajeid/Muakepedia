# Contributing to Muakepedia

## Workflow (GitHub Flow)

1. `main` is protected and always deployable. Never commit to it directly.
2. Branch from `main`: `type/<TASK-ID>-short-name`, e.g. `feat/P1-04-access-control`.
3. Commit with **Conventional Commits**: `type(scope): summary`
   - types: `feat`, `fix`, `docs`, `style`, `refactor`, `perf`, `test`, `build`, `ci`, `chore`, `revert`
4. Open a PR using the template; reference the task ID. CI must be green.
5. **Squash-merge** only; the branch is deleted automatically.
6. Update the task status in [`docs/TASKS.md`](docs/TASKS.md).

## Commit rules

- No AI/tool signatures, "Generated with" lines, or `Co-Authored-By` trailers for tools.
- Keep commits focused; one logical change per PR where possible.

## Reviews

- Run a code review at phase ends and before risky merges.
- Run a security review for auth, access control, forms, uploads, and before launch.

## Code conventions

- TypeScript strict; Arabic-only UI at launch, RTL-first (CSS logical properties), strings centralized.
- Access control is enforced server-side (Payload access functions), never only in the UI.
- Classification and article codes (`MAK-`, `MAA-`, `MAD-`, `MAC-`, `MAT-`) are immutable; archive instead of delete.

See [`docs/PLAN.md`](docs/PLAN.md) for architecture and scope.

## Git hooks

`pnpm install` enables Husky hooks automatically:

- **pre-commit** — ESLint `--fix` + Prettier on staged files; `gitleaks` secret scan if installed (`brew install gitleaks`).
- **commit-msg** — commitlint (Conventional Commits).
