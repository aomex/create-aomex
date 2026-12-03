# snapshot-demo

Node.js server scaffolded with [aomex](https://aomex.js.org). Read the docs before coding.

## Stack

| Item            | Value                           |
| --------------- | ------------------------------- |
| Package manager | pnpm                            |
| Platforms       | Web + Console                   |
| ORM             | None                            |
| Auth            | None (auth.md.ts scaffold kept) |
| Docs UI         | None                            |
| Deploy          | Docker                          |
| Timezone        | UTC                             |
| Cron            | Enabled                         |

## Prerequisites

1. Node.js version: `package.json` → `engines.node`; shared runtime flags: `node.config.json` (start with `--config-file=node.config.json`)
2. Install [Docker](https://www.docker.com/) or [OrbStack](https://orbstack.dev/) (local `docker-compose.yml` for DB / Redis)
3. Copy env: `cp .env.example .env` (edit as needed)
4. **Who loads `.env`**: local `start` / `aomex` use Node `--env-file*`; Docker deploy uses compose `env_file` (avoid COPY `.env` into the image); Prisma CLI loads via `loadEnvFile` in `prisma.config.ts` only (migrate/generate — not app processes)
5. Install deps:

```bash
pnpm install
```

## Start locally

```bash
pnpm start
```

This will:

- `docker compose up` local dependencies
- start HTTP (`src/web.ts`)
- start cron (`aomex cron:start`)

## Scripts

| Command                   | Description                                                             |
| ------------------------- | ----------------------------------------------------------------------- |
| `pnpm start`              | Start local deps + HTTP (and cron)                                      |
| `pnpm deploy:integration` | Deploy to integration                                                   |
| `pnpm deploy:production`  | Deploy to production                                                    |
| `pnpm deploy:api`         | Rebuild/restart api (default production; pass integration)              |
| `pnpm deploy:cron`        | Rebuild/restart cron (default production; pass integration)             |
| `pnpm cron:stats`         | Cron stats (auto-detect running production/integration compose)         |
| `pnpm cron:stop`          | Graceful stop cron (auto-detect running production/integration compose) |

## Deploy

Integration:

```bash
pnpm deploy:integration
```

Production:

```bash
pnpm deploy:production
```

See `Dockerfile.*` and `docker-compose-*.yml` for images and orchestration.

## Structure

```
.
├─ .husky/                            Git hooks
├─ .vscode/                           Editor recommendations
├─ AGENTS.md                          AI entry → aomex.md
├─ aomex.md                           aomex best practices for AI
├─ scripts/                           Start / deploy scripts
├─ src/
   ├─ commanders/                   Console commands
   ├─ configs/                      Environment configs
   ├─ constants/                    Constants
   ├─ middleware/                   Middleware
   ├─ routers/                      HTTP routers
   ├─ services/                     Business services
   ├─ cli.ts                        Console entry
   └─ web.ts                        HTTP entry
├─ .env.example                       Env example
├─ docker-compose.yml                 Local deps (DB / Redis)
├─ docker-compose-*.yml               Integration / production compose
├─ Dockerfile.*                       Integration / production images
├─ package.json                       Dependencies and scripts
├─ node.config.json                   Node.js runtime config
└─ tsconfig.json                      TypeScript config
```
