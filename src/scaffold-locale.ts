import type { DefaultLanguage } from './i18n-languages';
import {
  hasPlatform,
  type AuthStrategy,
  type ClusterStrategy,
  type DocsUI,
  type OAuth2Preset,
  type Orm,
  type PackageManager,
  type Platform,
  type PrismaDatabase,
  type ScaffoldOptions,
} from './types';

export const isChineseLanguage = (language: DefaultLanguage) =>
  language.startsWith('zh');

/** 脚手架写入模板的文案：zh-* 用中文，其余用英文 */
export const scaffoldText = (language: DefaultLanguage) => {
  if (isChineseLanguage(language)) {
    return {
      slowTrace: 'HTTP总时长',
      socketSlowTrace: 'Socket总时长',
      articleNotFound: '文章不存在',
      articleTag: 'Article',
      articleTagDesc: '文章 CRUD 与查询接口',
      systemTag: 'System',
      systemTagDesc: '系统探活与基础设施接口',
      articleIdDesc: '文章 ID',
      articleListSummary: '文章列表',
      articleListDesc: '获取全部文章，按创建时间倒序。',
      articleListResponse: '文章列表',
      articleGetSummary: '文章详情',
      articleGetDesc: '按 ID 查询单篇文章；不存在时返回 404。',
      articleGetResponse: '文章详情',
      articleCreateSummary: '创建文章',
      articleCreateDesc: '创建一篇新文章并返回完整记录。',
      articleCreateResponse: '创建成功',
      articleUpdateSummary: '更新文章',
      articleUpdateDesc: '按 ID 部分更新文章字段。',
      articleUpdateResponse: '更新后的文章',
      articleDeleteSummary: '删除文章',
      articleDeleteDesc: '按 ID 删除文章；成功无响应体。',
      articleDeleteResponse: '删除成功',
      articleExternalDocsDesc: 'aomex 文档',
      indexSummary: '健康检查 / 欢迎页',
      indexDesc: '简易探活接口，默认不出现在 OpenAPI 文档中。',
    } as const;
  }

  return {
    slowTrace: 'HTTP total duration',
    socketSlowTrace: 'Socket total duration',
    articleNotFound: 'Article not found',
    articleTag: 'Article',
    articleTagDesc: 'Article CRUD and query APIs',
    systemTag: 'System',
    systemTagDesc: 'Health checks and infrastructure',
    articleIdDesc: 'Article ID',
    articleListSummary: 'List articles',
    articleListDesc: 'Return all articles, newest first.',
    articleListResponse: 'Article list',
    articleGetSummary: 'Get article',
    articleGetDesc: 'Fetch one article by ID; 404 if missing.',
    articleGetResponse: 'Article detail',
    articleCreateSummary: 'Create article',
    articleCreateDesc: 'Create a new article and return the full record.',
    articleCreateResponse: 'Created article',
    articleUpdateSummary: 'Update article',
    articleUpdateDesc: 'Partially update an article by ID.',
    articleUpdateResponse: 'Updated article',
    articleDeleteSummary: 'Delete article',
    articleDeleteDesc: 'Delete an article by ID; empty body on success.',
    articleDeleteResponse: 'Deleted',
    articleExternalDocsDesc: 'aomex docs',
    indexSummary: 'Health / welcome',
    indexDesc: 'Simple probe endpoint; hidden from OpenAPI by default.',
  } as const;
};

type ReadmeOpts = {
  projectName: string;
  language: DefaultLanguage;
  packageManager: PackageManager;
  platforms: Platform[];
  docsUI: DocsUI;
  hasCron: boolean;
  orm: Orm;
  prismaDatabase?: PrismaDatabase;
  auth: AuthStrategy[];
  oauth2Presets: OAuth2Preset[];
  docker: boolean;
  timezone: string;
  cluster: ClusterStrategy;
};

const ormLabel = (orm: Orm, db?: PrismaDatabase, zh?: boolean): string => {
  if (orm === 'prisma') {
    return zh ? `Prisma（${db ?? 'mysql'}）` : `Prisma (${db ?? 'mysql'})`;
  }
  if (orm === 'mongoose') return 'Mongoose';
  return zh ? '无 ORM' : 'None';
};

const authStrategyLabel = (
  auth: AuthStrategy,
  oauth2Presets: OAuth2Preset[],
): string => {
  switch (auth) {
    case 'bearer':
      return 'Bearer Token';
    case 'jwt':
      return 'JWT';
    case 'api-key':
      return 'API Key';
    case 'session':
      return 'Session';
    case 'oauth2':
      return oauth2Presets.length > 0
        ? `OAuth / 微信 (${oauth2Presets.join(', ')})`
        : 'OAuth2（仅 client）';
  }
};

const authLabel = (
  auth: AuthStrategy[],
  oauth2Presets: OAuth2Preset[],
  zh?: boolean,
): string => {
  if (auth.length === 0) {
    return zh
      ? '未启用（auth.md.ts 模板已生成）'
      : 'None (auth.md.ts scaffold kept)';
  }
  return auth.map((a) => authStrategyLabel(a, oauth2Presets)).join(' + ');
};

const docsLabel = (docs: DocsUI): string => {
  if (docs === 'swagger') return 'Swagger UI';
  if (docs === 'redoc') return 'Redoc';
  if (docs === 'scalar') return 'Scalar UI';
  return '';
};

const platformsLabel = (platforms: Platform[], zh?: boolean): string => {
  const labels: string[] = [];
  if (platforms.includes('web')) labels.push('Web');
  if (platforms.includes('console')) labels.push('Console');
  if (platforms.includes('websocket')) {
    labels.push(zh ? 'Websocket' : 'Websocket');
  }
  return labels.join(' + ') || (zh ? '无' : 'None');
};

const docsMiddlewareFile = (_docs: DocsUI): string => 'docs.md.ts';

const buildTree = (opts: ReadmeOpts, zh: boolean): string => {
  const lines: string[] = ['.'];
  const note = (path: string, desc: string) => `├─ ${path.padEnd(34)} ${desc}`;

  lines.push(
    note('.husky/', zh ? 'Git hooks' : 'Git hooks'),
    note('.vscode/', zh ? '编辑器推荐与设置' : 'Editor recommendations'),
    note(
      'AGENTS.md',
      zh ? 'AI 常驻入口（指向 aomex.md）' : 'AI entry → aomex.md',
    ),
    note(
      'aomex.md',
      zh ? 'aomex 最佳实践（给 AI）' : 'aomex best practices for AI',
    ),
  );

  if (opts.orm === 'prisma') {
    lines.push(
      note('prisma/', zh ? '数据表结构与 migrations' : 'Schema and migrations'),
    );
  }

  lines.push(
    note('scripts/', zh ? '启动与部署脚本' : 'Start / deploy scripts'),
  );
  lines.push(zh ? '├─ src/' : '├─ src/');
  const enableWeb = hasPlatform(opts.platforms, 'web');
  const enableConsole = hasPlatform(opts.platforms, 'console');
  const enableWebsocket = hasPlatform(opts.platforms, 'websocket');

  if (enableConsole) {
    lines.push(
      `   ├─ commanders/                   ${zh ? '控制台指令' : 'Console commands'}`,
    );
  }
  lines.push(
    `   ├─ configs/                      ${zh ? '多环境配置' : 'Environment configs'}`,
  );
  if (enableWeb) {
    lines.push(
      `   ├─ constants/                    ${zh ? '常量' : 'Constants'}`,
    );
    lines.push(
      `   ├─ middleware/                   ${zh ? '中间件' : 'Middleware'}`,
    );
  }
  if (opts.orm === 'mongoose') {
    lines.push(
      `   ├─ models/                       ${zh ? 'Mongoose 模型' : 'Mongoose models'}`,
    );
  }
  if (enableWeb) {
    lines.push(
      `   ├─ routers/                      ${zh ? 'HTTP 路由' : 'HTTP routers'}`,
    );
  }
  if (enableWebsocket) {
    lines.push(
      `   ├─ channels/                     ${zh ? 'WebSocket Channel' : 'WebSocket channels'}`,
    );
  }
  if (opts.orm === 'prisma') {
    lines.push(
      `   ├─ schemas/                      ${zh ? '业务 schema（Prisma 派生等）' : 'App schemas (Prisma-derived, etc.)'}`,
    );
    lines.push(
      `   ├─ generated/                    ${zh ? 'Prisma / aomex 生成代码' : 'Generated Prisma / aomex code'}`,
    );
  }
  lines.push(
    `   ├─ services/                     ${zh ? '业务服务' : 'Business services'}`,
  );
  const entries: string[] = [];
  if (enableConsole) {
    entries.push(
      `   ├─ cli.ts                        ${zh ? 'Console 入口' : 'Console entry'}`,
    );
  }
  if (enableWeb) {
    entries.push(
      `   ├─ web.ts                        ${zh ? 'HTTP 入口' : 'HTTP entry'}`,
    );
  }
  if (enableWebsocket) {
    entries.push(
      `   ├─ ws.ts                         ${zh ? 'WebSocket 入口' : 'WebSocket entry'}`,
    );
  }
  if (entries.length > 0) {
    const last = entries[entries.length - 1]!.replace('├─', '└─');
    entries[entries.length - 1] = last;
    lines.push(...entries);
  }

  lines.push(
    note('.env.example', zh ? '环境变量示例' : 'Env example'),
    note(
      'docker-compose.yml',
      zh ? '本地依赖（数据库 / Redis）' : 'Local deps (DB / Redis)',
    ),
  );

  if (opts.docker) {
    lines.push(
      note(
        'docker-compose-*.yml',
        zh ? '集成 / 生产部署编排' : 'Integration / production compose',
      ),
      note(
        'Dockerfile.*',
        zh ? '集成 / 生产镜像' : 'Integration / production images',
      ),
    );
  }

  if (opts.cluster === 'pm2') {
    lines.push(
      note('ecosystem.config.cjs', zh ? 'PM2 进程配置' : 'PM2 process file'),
    );
  }

  if (opts.orm === 'prisma') {
    lines.push(note('prisma.config.ts', zh ? 'Prisma 配置' : 'Prisma config'));
  }

  lines.push(
    note('package.json', zh ? '依赖与脚本' : 'Dependencies and scripts'),
    note(
      'node.config.json',
      zh ? 'Node.js 运行时配置' : 'Node.js runtime config',
    ),
    '└─ tsconfig.json'.padEnd(37) +
      (zh ? ' TypeScript 配置' : ' TypeScript config'),
  );

  return lines.join('\n');
};

const buildScriptsTable = (opts: ReadmeOpts, zh: boolean): string => {
  const pm = opts.packageManager;
  const rows: [string, string][] = [
    [
      `${pm} start`,
      zh
        ? '拉起本地依赖并启动 HTTP（及 cron）'
        : 'Start local deps + HTTP (and cron)',
    ],
  ];

  if (opts.docker) {
    rows.push(
      [
        `${pm} deploy:integration`,
        zh ? '部署到集成环境' : 'Deploy to integration',
      ],
      [
        `${pm} deploy:production`,
        zh ? '部署到生产环境' : 'Deploy to production',
      ],
      [
        `${pm} deploy:api`,
        zh ? '仅重建并重启 api 容器' : 'Rebuild/restart api only',
      ],
    );
    if (opts.hasCron) {
      rows.push([
        `${pm} deploy:cron`,
        zh ? '仅重建并重启 cron 容器' : 'Rebuild/restart cron only',
      ]);
      rows.push(
        [`${pm} cron:stats`, zh ? '查看定时任务状态' : 'Show cron job stats'],
        [`${pm} cron:stop`, zh ? '停止定时任务' : 'Stop cron jobs'],
      );
    }
  } else {
    rows.push(
      [
        `${pm} deploy:integration`,
        zh
          ? '同步环境变量并用 tsx 启动（集成）'
          : 'Sync env and start with tsx (integration)',
      ],
      [
        `${pm} deploy:production`,
        zh
          ? '同步环境变量并用 tsx 启动（生产）'
          : 'Sync env and start with tsx (production)',
      ],
    );
  }

  if (opts.cluster === 'pm2') {
    rows.push(
      [
        `${pm} pm2:start`,
        zh
          ? opts.docker
            ? 'PM2 启动（编译后的 src/web.js）'
            : 'PM2 启动（tsx 直接跑 src/web.ts）'
          : opts.docker
            ? 'PM2 start (built src/web.js)'
            : 'PM2 start (tsx src/web.ts)',
      ],
      [`${pm} pm2:reload`, zh ? 'PM2 零停机重载' : 'PM2 zero-downtime reload'],
      [`${pm} pm2:stop`, zh ? 'PM2 停止' : 'PM2 stop'],
    );
  }

  const head = zh
    ? `| 命令 | 说明 |\n| --- | --- |`
    : `| Command | Description |\n| --- | --- |`;
  return `${head}\n${rows.map(([c, d]) => `| \`${c}\` | ${d} |`).join('\n')}`;
};

export const generateReadme = (opts: {
  projectName: string;
  language: DefaultLanguage;
  packageManager: PackageManager | string;
  platforms: Platform[];
  docsUI: DocsUI;
  /** @deprecated 使用 orm */
  hasPrisma?: boolean;
  hasCron: boolean;
  orm?: Orm;
  prismaDatabase?: PrismaDatabase;
  auth?: AuthStrategy[];
  oauth2Presets?: OAuth2Preset[];
  docker?: boolean;
  timezone: string;
  cluster?: ClusterStrategy;
}): string => {
  const zh = isChineseLanguage(opts.language);
  const pm = opts.packageManager as PackageManager;
  const orm: Orm = opts.orm ?? (opts.hasPrisma ? 'prisma' : 'none');
  const docker = opts.docker ?? true;
  const cluster = opts.cluster ?? 'none';
  const auth = opts.auth ?? [];
  const oauth2Presets = opts.oauth2Presets ?? [];
  const platforms = opts.platforms;
  const enableWeb = hasPlatform(platforms, 'web');
  const enableWebsocket = hasPlatform(platforms, 'websocket');
  const readme: ReadmeOpts = {
    projectName: opts.projectName,
    language: opts.language,
    packageManager: pm,
    platforms,
    docsUI: opts.docsUI,
    hasCron: opts.hasCron,
    orm,
    prismaDatabase: opts.prismaDatabase,
    auth,
    oauth2Presets,
    docker,
    timezone: opts.timezone,
    cluster,
  };

  const docsName = docsLabel(opts.docsUI);
  const docsFile = docsMiddlewareFile(opts.docsUI);
  const platformName = platformsLabel(platforms, zh);

  const bareDeployHintZh =
    cluster === 'pm2'
      ? '会同步 `.env.*`，并用 PM2 + tsx 直接跑 `src/web.ts`（与本地一致，不编译）。'
      : '会同步 `.env.*`，并用 tsx 直接跑 `src/web.ts`（与本地一致，不编译）。';
  const bareDeployHintEn =
    cluster === 'pm2'
      ? 'Syncs `.env.*`, then PM2 + tsx runs `src/web.ts` (same as local, no compile).'
      : 'Syncs `.env.*`, then tsx runs `src/web.ts` (same as local, no compile).';

  const deploySectionZh = docker
    ? `## 部署

集成环境：

\`\`\`bash
${pm} deploy:integration
\`\`\`

生产环境：

\`\`\`bash
${pm} deploy:production
\`\`\`

镜像构建与容器编排见 \`Dockerfile.*\`、\`docker-compose-*.yml\`。
`
    : `## 部署

集成环境：

\`\`\`bash
${pm} deploy:integration
\`\`\`

生产环境：

\`\`\`bash
${pm} deploy:production
\`\`\`

${bareDeployHintZh}
`;

  const deploySectionEn = docker
    ? `## Deploy

Integration:

\`\`\`bash
${pm} deploy:integration
\`\`\`

Production:

\`\`\`bash
${pm} deploy:production
\`\`\`

See \`Dockerfile.*\` and \`docker-compose-*.yml\` for images and orchestration.
`
    : `## Deploy

Integration:

\`\`\`bash
${pm} deploy:integration
\`\`\`

Production:

\`\`\`bash
${pm} deploy:production
\`\`\`

${bareDeployHintEn}
`;

  if (zh) {
    const docsParts: string[] = [];
    if (opts.docsUI !== 'none') {
      docsParts.push(
        `- OpenAPI：\`src/middleware/${docsFile}\` 的 \`uriPrefix\``,
      );
    }
    if (enableWebsocket) {
      docsParts.push(
        '- AsyncAPI：`src/middleware/asyncapi.md.ts` 的 `uriPrefix`；WebSocket：`ws://localhost:$PORT/ws`',
      );
    }
    const docsSection =
      docsParts.length === 0
        ? ''
        : `## API 文档

启动后访问（**生产环境默认关闭**）：

${docsParts.join('\n')}

`;

    return `# ${opts.projectName}

基于 [aomex](https://aomex.js.org) 的 Node.js 服务端项目。开发前请先阅读官方文档。

## 技术选型

| 项 | 值 |
| --- | --- |
| 包管理器 | ${pm} |
| 平台 | ${platformName} |
| ORM | ${ormLabel(orm, opts.prismaDatabase, true)} |
| 认证 | ${enableWeb ? authLabel(readme.auth, readme.oauth2Presets, true) : '—'} |
| 文档 UI | ${docsName || (enableWebsocket ? 'AsyncAPI UI' : '无')} |
| 部署方式 | ${docker ? 'Docker' : cluster === 'pm2' ? 'PM2' : '裸机 / 进程'} |
| 时区 | ${readme.timezone} |
| 定时任务 | ${opts.hasCron ? '已启用' : '未启用'} |

## 环境准备

1. Node.js 版本见 \`package.json\` → \`engines.node\`；共用运行参数见 \`node.config.json\`（启动需 \`--config-file=node.config.json\`）
2. 安装 [Docker](https://www.docker.com/) 或 [OrbStack](https://orbstack.dev/)（本地 \`docker-compose.yml\` 用于数据库 / Redis）
3. 复制环境变量：\`cp .env.example .env\`（按需修改）
4. 安装依赖：

\`\`\`bash
${pm} install
\`\`\`

## 本地启动

\`\`\`bash
${pm} start
\`\`\`

默认会：

- \`docker compose up\` 拉起本地依赖
${orm === 'prisma' ? '- 执行 \`prisma generate\` / migrate 或 db push\n' : ''}${enableWeb ? '- 启动 HTTP 服务（`src/web.ts`）\n' : ''}${enableWebsocket ? '- 挂载 WebSocket（`src/ws.ts` → `/ws`）\n' : ''}${opts.hasCron ? '- 启动 cron（`aomex cron:start`）\n' : ''}
${docsSection}## 常用脚本

${buildScriptsTable(readme, true)}

${deploySectionZh}## 目录结构

\`\`\`
${buildTree(readme, true)}
\`\`\`
`;
  }

  {
    const docsParts: string[] = [];
    if (opts.docsUI !== 'none') {
      docsParts.push(
        `- OpenAPI: \`uriPrefix\` in \`src/middleware/${docsFile}\``,
      );
    }
    if (enableWebsocket) {
      docsParts.push(
        '- AsyncAPI: `uriPrefix` in `src/middleware/asyncapi.md.ts`; WebSocket: `ws://localhost:$PORT/ws`',
      );
    }
    const docsSection =
      docsParts.length === 0
        ? ''
        : `## API docs

After start (**disabled** in production by default):

${docsParts.join('\n')}

`;

    return `# ${opts.projectName}

Node.js server scaffolded with [aomex](https://aomex.js.org). Read the docs before coding.

## Stack

| Item | Value |
| --- | --- |
| Package manager | ${pm} |
| Platforms | ${platformName} |
| ORM | ${ormLabel(orm, opts.prismaDatabase)} |
| Auth | ${enableWeb ? authLabel(readme.auth, readme.oauth2Presets) : '—'} |
| Docs UI | ${docsName || (enableWebsocket ? 'AsyncAPI UI' : 'None')} |
| Deploy | ${docker ? 'Docker' : cluster === 'pm2' ? 'PM2' : 'Bare metal'} |
| Timezone | ${readme.timezone} |
| Cron | ${opts.hasCron ? 'Enabled' : 'Disabled'} |

## Prerequisites

1. Node.js version: \`package.json\` → \`engines.node\`; shared runtime flags: \`node.config.json\` (start with \`--config-file=node.config.json\`)
2. Install [Docker](https://www.docker.com/) or [OrbStack](https://orbstack.dev/) (local \`docker-compose.yml\` for DB / Redis)
3. Copy env: \`cp .env.example .env\` (edit as needed)
4. Install deps:

\`\`\`bash
${pm} install
\`\`\`

## Start locally

\`\`\`bash
${pm} start
\`\`\`

This will:

- \`docker compose up\` local dependencies
${orm === 'prisma' ? '- run \`prisma generate\` / migrate or db push\n' : ''}${enableWeb ? '- start HTTP (`src/web.ts`)\n' : ''}${enableWebsocket ? '- attach WebSocket (`src/ws.ts` → `/ws`)\n' : ''}${opts.hasCron ? '- start cron (`aomex cron:start`)\n' : ''}
${docsSection}## Scripts

${buildScriptsTable(readme, false)}

${deploySectionEn}## Structure

\`\`\`
${buildTree(readme, false)}
\`\`\`
`;
  }
};

/** 供 project-files 传入完整选项 */
export const generateReadmeFromOptions = (
  projectName: string,
  options: ScaffoldOptions,
): string =>
  generateReadme({
    projectName,
    language: options.language,
    packageManager: options.packageManager,
    platforms: options.platforms,
    docsUI: options.docsUI,
    hasCron:
      hasPlatform(options.platforms, 'console') &&
      options.consoleMiddlewares.includes('cron'),
    orm: options.orm,
    prismaDatabase: options.prismaDatabase,
    auth: options.auth,
    oauth2Presets: options.oauth2Presets,
    docker: options.docker,
    timezone: options.timezone,
    cluster: options.cluster,
  });
