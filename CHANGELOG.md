# Changelog

## Unreleased

### Breaking / 行为变更

- **移除非 Docker 部署模式**：脚手架始终生成 Dockerfile / deploy compose / deploy 脚本；`--docker=false` 与裸机 `deploy.mjs`（tsx 直跑）已删除。服务端以容器部署为默认约定。
- 开发配置 `src/configs/development.ts` **不再**调用 `process.loadEnvFile('.env')`。本地与 CLI 改为 Node 原生加载：
  - `pnpm start` → web 子进程 `--env-file=.env`
  - `pnpm aomex` → `scripts.aomex` 中 `--env-file-if-exists=.env`
  - Docker `CMD` → `--env-file-if-exists=.env`（密钥仍优先靠 compose `env_file`）
- Prisma CLI 仍在 `prisma.config.ts` 使用 `loadEnvFile`（仅 migrate/generate，与业务进程分离）。
- **PM2 方案改为容器内 `pm2-runtime` demo**：去掉宿主机 \`pm2:start\` / \`reload\` / \`stop\`；由 Dockerfile \`CMD pm2-runtime ecosystem.config.mjs\` 启动（示例 \`example/cluster-pm2\`）。

### Fixes

- PM2 \`ecosystem.config.mjs\`（ESM \`export const apps\`）：补 \`--env-file*\` 与 config 对齐（供容器内 pm2-runtime）
- `cron:stats` / `cron:stop`：自动探测哪份 `docker-compose-{production|integration}.yml` 里 cron 在跑（不碰本地 `docker-compose.yml`）
- 部署 compose：`api` / `cron` `depends_on` migration `service_completed_successfully`

### Chore

- CI：`pnpm test` + `pnpm tsc`；发版前同样强制
- 快照版本单源：`src/pinned-versions.ts` 从根 `package.json` 读取
