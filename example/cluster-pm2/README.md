# snapshot-demo

基于 [aomex](https://aomex.js.org) 的 Node.js 服务端项目。开发前请先阅读官方文档。

## 技术选型

| 项       | 值                              |
| -------- | ------------------------------- |
| 包管理器 | pnpm                            |
| 平台     | Web + Console                   |
| ORM      | 无 ORM                          |
| 认证     | 未启用（auth.md.ts 模板已生成） |
| 文档 UI  | 无                              |
| 部署方式 | Docker（pm2-runtime）           |
| 时区     | UTC                             |
| 定时任务 | 已启用                          |

## 环境准备

1. Node.js 版本见 `package.json` → `engines.node`；共用运行参数见 `node.config.json`（启动需 `--config-file=node.config.json`）
2. 安装 [Docker](https://www.docker.com/) 或 [OrbStack](https://orbstack.dev/)（本地 `docker-compose.yml` 用于数据库 / Redis）
3. 复制环境变量：`cp .env.example .env`（按需修改）
4. **`.env` 由谁加载**：本地 `start` / `aomex` 经 `node.config.json` 的 `import` 跑 `scripts/load-env.mjs`；Docker 部署靠 compose `env_file`（`.dockerignore` 排除 `.env*`）；Prisma CLI 在 `prisma.config.ts` 里同样 `import` 该脚本
5. 安装依赖：

```bash
pnpm install
```

## 本地启动

```bash
pnpm start
```

默认会：

- `docker compose up` 拉起本地依赖
- 启动 HTTP 服务（`src/web.ts`）
- 启动 cron（`aomex cron:start`）

## 常用脚本

| 命令                      | 说明                                                                |
| ------------------------- | ------------------------------------------------------------------- |
| `pnpm start`              | 拉起本地依赖并启动 HTTP（及 cron）                                  |
| `pnpm deploy:integration` | 部署到集成环境                                                      |
| `pnpm deploy:production`  | 部署到生产环境                                                      |
| `pnpm deploy:api`         | 仅重建并重启 api（默认 production；可传 integration）               |
| `pnpm deploy:cron`        | 仅重建并重启 cron（默认 production；可传 integration）              |
| `pnpm cron:stats`         | 查看正在运行的 cron 状态（自动识别 production/integration compose） |
| `pnpm cron:stop`          | 优雅停止正在运行的 cron（自动识别 production/integration compose）  |

## 部署

集成环境：

```bash
pnpm deploy:integration
```

生产环境：

```bash
pnpm deploy:production
```

镜像构建与容器编排见 `Dockerfile.*`、`docker-compose-*.yml`。

### PM2（pm2-runtime）

本方案在**容器内**用 `pm2-runtime` + `ecosystem.config.mjs` 做单容器多进程（Dockerfile `CMD` 已写好）。本地 `pnpm start` 仍是单进程开发；生产用 `pnpm deploy:*`。勿再叠 clusterListen / `compose --scale`，也不要在宿主机 `pm2 start`。

## 目录结构

```
.
├─ .husky/                            Git hooks
├─ .vscode/                           编辑器推荐与设置
├─ AGENTS.md                          AI 常驻入口（指向 aomex.md）
├─ aomex.md                           aomex 最佳实践（给 AI）
├─ scripts/                           启动与部署脚本
├─ src/
   ├─ commanders/                   控制台指令
   ├─ configs/                      多环境配置
   ├─ constants/                    常量
   ├─ middleware/                   中间件
   ├─ routers/                      HTTP 路由
   ├─ services/                     业务服务
   ├─ cli.ts                        Console 入口
   └─ web.ts                        HTTP 入口
├─ .env.example                       环境变量示例
├─ docker-compose.yml                 本地依赖（数据库 / Redis）
├─ docker-compose-*.yml               集成 / 生产部署编排
├─ Dockerfile.*                       集成 / 生产镜像
├─ ecosystem.config.mjs               pm2-runtime 进程配置（ESM，容器 CMD）
├─ package.json                       依赖与脚本
├─ node.config.json                   Node.js 运行时配置
└─ tsconfig.json                      TypeScript 配置
```
