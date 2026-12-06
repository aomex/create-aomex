# snapshot-demo

基于 [aomex](https://aomex.js.org) 的 Node.js 服务端项目。开发前请先阅读官方文档。

## 技术选型

| 项       | 值                                                                     |
| -------- | ---------------------------------------------------------------------- |
| 包管理器 | pnpm                                                                   |
| 平台     | Web + Console + Websocket                                              |
| ORM      | Prisma（mysql）                                                        |
| 认证     | Bearer Token + JWT + API Key + Session + OAuth / 微信 (github, google) |
| 文档 UI  | Swagger UI                                                             |
| 部署方式 | Docker（clusterListen）                                                |
| 时区     | UTC                                                                    |
| 定时任务 | 已启用                                                                 |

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
- 执行 `prisma generate` / migrate 或 db push
- 启动 HTTP 服务（`src/web.ts`）
- 挂载 WebSocket（`src/ws.ts` → `/ws`）
- 启动 cron（`aomex cron:start`）

## API 文档

启动后访问（**生产环境默认关闭**）：

- OpenAPI：`src/middleware/docs.md.ts` 的 `uriPrefix`
- AsyncAPI：`src/middleware/asyncapi.md.ts` 的 `uriPrefix`；WebSocket：`ws://localhost:$PORT/ws`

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

## 目录结构

```
.
├─ .husky/                            Git hooks
├─ .vscode/                           编辑器推荐与设置
├─ AGENTS.md                          AI 常驻入口（指向 aomex.md）
├─ aomex.md                           aomex 最佳实践（给 AI）
├─ prisma/                            数据表结构与 migrations
├─ scripts/                           启动与部署脚本
├─ src/
   ├─ commanders/                   控制台指令
   ├─ configs/                      多环境配置
   ├─ constants/                    常量
   ├─ middleware/                   中间件
   ├─ routers/                      HTTP 路由
   ├─ channels/                     WebSocket Channel
   ├─ schemas/                      业务 schema（Prisma 派生等）
   ├─ generated/                    Prisma / aomex 生成代码
   ├─ services/                     业务服务
   ├─ cli.ts                        Console 入口
   ├─ web.ts                        HTTP 入口
   └─ ws.ts                         WebSocket 入口
├─ .env.example                       环境变量示例
├─ docker-compose.yml                 本地依赖（数据库 / Redis）
├─ docker-compose-*.yml               集成 / 生产部署编排
├─ Dockerfile.*                       集成 / 生产镜像
├─ prisma.config.ts                   Prisma 配置
├─ package.json                       依赖与脚本
├─ node.config.json                   Node.js 运行时配置
└─ tsconfig.json                      TypeScript 配置
```
