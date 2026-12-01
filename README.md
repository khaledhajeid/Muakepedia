<p align="center"><img src="assets/brand/mark-brand.png" alt="Muakepedia" width="120"></p>

# Muakepedia — موسوعة مُواكب عربي العلمية

Arabic scientific encyclopedia built with **Next.js** + **Payload CMS 3** (admin at `/admin`) on **PostgreSQL**.

- Plan: [`docs/PLAN.md`](docs/PLAN.md) · Tasks: [`docs/TASKS.md`](docs/TASKS.md) · Contributing: [`CONTRIBUTING.md`](CONTRIBUTING.md)

## Requirements

- Node **24 LTS** (see `.nvmrc`; Node ≥26.13 also works) · pnpm 11 · Docker

## Quick start

```bash
cp .env.example .env              # set PAYLOAD_SECRET: openssl rand -hex 32
docker compose up -d --wait       # local Postgres
pnpm install
pnpm dev                          # http://localhost:3000 · admin: /admin
```

## Scripts

| Script                                            | Purpose                  |
| ------------------------------------------------- | ------------------------ |
| `pnpm dev`                                        | Dev server               |
| `pnpm build` / `pnpm start`                       | Production build / serve |
| `pnpm typecheck` · `pnpm lint`                    | Static checks            |
| `pnpm test:int` · `pnpm test:e2e`                 | Vitest / Playwright      |
| `pnpm generate:types` · `pnpm generate:importmap` | Payload codegen          |

## Repository layout

```
.github/          CI workflows, templates, Dependabot, CODEOWNERS
assets/brand/     Logo source files (not covered by the code license)
docs/             Plan, task tracker, reference documents
src/app/          Next.js App Router — (frontend) public site, (payload) admin + API
src/collections/  Payload collections (data model + access control)
tests/            Vitest integration (int/) and Playwright E2E (e2e/)
```

## License

Source code: [MIT](LICENSE). The name, logo (`assets/brand/`), reference documents (`docs/reference/`) and encyclopedia content are **not** covered by the MIT license — see [NOTICE](NOTICE).
