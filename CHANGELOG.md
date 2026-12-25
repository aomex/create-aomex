# Changelog

## Unreleased

### Breaking / 行为变更

- **移除非 Docker 部署模式**：脚手架始终生成 Dockerfile / deploy compose / deploy 脚本；`--docker=false` 与裸机 `deploy.mjs`（tsx 直跑）已删除。服务端以容器部署为默认约定。
- 开发配置 `src/configs/development.ts` **不再**调用 `process.loadEnvFile('.env')`。本地与 CLI 改为 Node 原生加载：
  - `pnpm start` → web 子进程 `--env-file=.env`
  - `pnpm aomex` → `scripts.aomex` 中 `--env-file-if-exists=.env`
  - Docker `CMD` → `--env-file-if-exists=.env`（密钥仍优先靠 compose `env_file`）
- Prisma CLI 仍在 `prisma.config.ts` 使用 `loadEnvFile`（仅 migrate/generate，与业务进程分离）。
- `.env` 改为 `dotenv`：`node.config.json` 的 `import` 直接预加载 `dotenv/config`；Prisma CLI 在 `prisma.config.ts` 同样 `import 'dotenv/config'`；删除 `scripts/load-env.mjs`。
- 部署脚本合并为 `scripts/deploy.mjs`：`deploy:api` / `deploy:cron` 改为传入 `api` / `cron`；删除 `scripts/deploy-api.mjs` 与 `scripts/deploy-cron.mjs`。
- cron 运维改为 `@aomex-contrib/project-tools` 的 `cron-stats` / `cron-stop`：`package.json` 直接 `project-tools cron-stats cron` / `project-tools cron-stop cron`；删除 `scripts/cron-action.mjs`、`scripts/docker-cron-stats.mjs` 与 `scripts/docker-cron-stop.mjs`。
- 构建 / Docker 辅助改由 `@aomex-contrib/project-tools` 提供：`scripts/build.sh`（原 `build-in-docker.sh`）调用 `esbuild-minify build tsconfig.json` / `fix-source-map build` / `delete-files`；`deploy.mjs` / `start.mjs` 从 `@aomex-contrib/project-tools` 引入；compose 按 `docker-compose-*.yml` 查找，`cron` 服务名由生成脚本传入。`start.mjs` 的本地 compose 启停、子进程收尾，以及 web / CLI 拉起也改走该包（`startLocalWeb` / `startLocalCli`）；Ctrl+C 停 cron 改为 `runCronStop('cron')`，退出码由 `runCronStop` 返回；`stopCronWithProgress` 改为返回退出码，由调用方决定是否 `process.exit`。删除生成物 `scripts/build-minify.mjs`、`scripts/build-fix-source-map.mjs`、`scripts/build-clear-cache.mjs`、`scripts/docker-cli.mjs`。本包放在生产 `dependencies`（`delete-files` 在 `install --prod` 之后执行）。生成项目不再直接声明 `esbuild`、`tsx`、`@aomex-contrib/why-running`，由该包依赖提供。
- **PM2 方案改为容器内 `pm2-runtime` demo**：去掉宿主机 \`pm2:start\` / \`reload\` / \`stop\`；由 Dockerfile \`CMD pm2-runtime ecosystem.config.mjs\` 启动（示例 \`example/cluster-pm2\`）。

### Features

- ORM 增加 Drizzle：`--orm=drizzle`，数据库可选 MySQL / PostgreSQL / SQLite；生成 `src/models/*.model.ts`、`drizzle.config.ts`、`drizzleInput` / `drizzleOutput` 派生 schema，以及 `withDrizzleTransactionContext`
- Prisma：\`prisma.service.ts\` 用 \`withPrismaTransactionContext\` 包装客户端，\`$transaction\` 回调内继续用 \`prisma\`，不必传 \`tx\`

### Fixes

- PM2 \`ecosystem.config.mjs\`（ESM \`export const apps\`）：补 \`--env-file*\` 与 config 对齐（供容器内 pm2-runtime）
- `cron:stats` / `cron:stop`：有部署 `cron` 容器时走 `docker-compose-{production|integration}.yml`；没有则走本地宿主机 `aomex cron:*`。按容器 id 去重（两份 compose 默认共用项目名，否则会连跑两遍、Ctrl+C 要按两次）
- 部署 compose 增加顶层 `name: <project>-<env>`，production / integration 不再共用目录名当 Compose 项目名
- 本地 `docker-compose.yml` 增加顶层 `name: <project>-development`，与部署栈、旧目录名项目隔离
- 部署 compose：`api` / `cron` `depends_on` migration `service_completed_successfully`
- 容器停 cron：\`deploy\` / \`deploy:cron\` / \`cron:stop\` / \`cron:stats\` 统一 \`.mjs\`（共享 \`scripts/docker-cli.mjs\`）；停 cron 为 \`restart=no\` → \`exec aomex cron:stop\` → \`compose stop\`（默认宽限）→ 写回 \`unless-stopped\`（stop 不删容器）；\`docker update\` 成功时的容器 id 不再打到终端（失败 stderr 仍可见）；已去掉 cron \`stop_grace_period\`（脚本路径下容器多已自退）
- \`cron:stop\`：恢复忽略 exit 130（SIGINT）/ 137（SIGKILL）；进度表 Ctrl+C 后继续 \`compose stop\`，避免 \`unless-stopped\` 把刚排空的 cron 拉起来
- 部署 / cron：运行时 \`docker info\` 探测，能直连则不用 \`sudo\`（无 docker 组 / Windows 无 sudo 也可）
- \`scripts/docker-cli.mjs\`：去掉未使用的 \`spawnDocker\`，内部探测函数不再 export，停 cron 的容器 id 查询与退出码处理收拢
- \`build-in-docker.sh\`：生产安装后由 \`scripts/build-clear-cache.mjs\` 删除 pnpm store，以及 \`node_modules\` 里的 source map 与 \`.d.ts\` / \`.d.mts\` / \`.d.cts\` 声明文件（原先只清一层 .d.ts）；pnpm 直接删掉 store，避免 hardlink 让声明文件仍留在镜像里

### Chore

- 钉版：`@aomex/*` 升至 `4.26.0`；`drizzle-orm@0.45.4` / `drizzle-kit@0.31.11`；Mongoose 对齐 `@aomex/mongoose` peer，生成项目改为 `mongoose@^9.13.6`
- CI：`pnpm test` + `pnpm tsc`；发版前同样强制
- 快照版本单源：`src/pinned-versions.ts` 从根 `package.json` 读取
