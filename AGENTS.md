# AGENTS.md

本仓库是 **create-aomex 脚手架**（生成 aomex 项目），不是业务应用。

- 改交互 / 生成逻辑：看 `src/`（如 `select-options`、`generators`、`project-files`）
- 改「写入用户项目的 AI 指引」：只改 [`src/skills/aomex-skill.ts`](./src/skills/aomex-skill.ts)  
  （脚手架会把它写成用户项目根目录的 `aomex.md`）
- 本仓库根目录**不要**再放一份 `aomex.md`，避免和生成器双份漂移
- `@aomex/*` / prisma / `@aomex-contrib/*` 钉版：改根 `package.json#devDependencies`，快照测试经 [`src/pinned-versions.ts`](./src/pinned-versions.ts) 读取；真实 `create` 运行时仍 resolve npm latest
- 每次重新生成 example 快照（`pnpm test:update`）后，必须再执行 `pnpm tsc`，确认根目录与各 `example/*` 类型检查通过（CI 会跑 `pnpm test` + `pnpm tsc`）
