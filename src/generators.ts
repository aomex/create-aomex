import type {
  AuthStrategy,
  ClusterStrategy,
  ConsoleMiddleware,
  DefaultLanguage,
  DocsUI,
  LoggerTransport,
  OAuth2Preset,
  Orm,
  PackageManager,
  PrismaDatabase,
  ScaffoldOptions,
  WebPlugin,
} from './types';
import {
  OAUTH2_PRESET_META,
  oauth2PresetMetas,
  type OAuth2PresetMeta,
} from './oauth2-presets';
import { scaffoldText } from './scaffold-locale';

/**
 * 本地执行依赖二进制前缀。
 * pnpm/yarn 可直接 `pnpm aomex` / `yarn aomex`；npm 需 `npm exec --`。
 */
export const packageManagerExec = (pm: PackageManager): string => {
  if (pm === 'pnpm') return 'pnpm';
  if (pm === 'yarn') return 'yarn';
  return 'npm exec --';
};

/**
 * 依赖安装脚本白名单，三家共用同一策略：
 * - pnpm → `pnpm-workspace.yaml` allowBuilds
 * - npm  → package.json allowScripts
 * - yarn → package.json dependenciesMeta.*.built（Yarn 4.14+ 默认 enableScripts:false）
 */
export const buildAllowInstallScripts = (): Record<string, boolean> => {
  const allow: Record<string, boolean> = {
    '@prisma/client': true,
    '@prisma/engines': true,
    '@scarf/scarf': false,
    'esbuild': true,
    'prisma': true,
  };
  return Object.fromEntries(
    Object.entries(allow).sort(([a], [b]) => a.localeCompare(b)),
  );
};

/** 渲染 pnpm-workspace.yaml 的 allowBuilds 段 */
export const formatPnpmAllowBuilds = (
  allow: Record<string, boolean>,
): string => {
  const lines = Object.entries(allow).map(([name, enabled]) => {
    const key = name.startsWith('@') ? `'${name}'` : name;
    return `  ${key}: ${enabled}`;
  });
  return `allowBuilds:\n${lines.join('\n')}\n`;
};

/** Yarn：dependenciesMeta.<pkg>.built */
export const toYarnDependenciesMeta = (
  allow: Record<string, boolean>,
): Record<string, { built: boolean }> =>
  Object.fromEntries(
    Object.entries(allow).map(([name, built]) => [name, { built }]),
  );

export const prismaAdapterMeta = (
  db: PrismaDatabase,
): {
  adapterPkg?: string;
  driverPkgs: string[];
  importLines: string[];
  createAdapter: string;
  useAdapter: boolean;
} => {
  switch (db) {
    case 'mysql':
      return {
        adapterPkg: '@prisma/adapter-mariadb',
        driverPkgs: [],
        importLines: [
          `import { PrismaMariaDb } from '@prisma/adapter-mariadb';`,
        ],
        createAdapter: `const parsed = new URL(configs.database);
const adapter = new PrismaMariaDb({
  host: parsed.hostname,
  port: parseInt(parsed.port || '3306', 10),
  user: decodeURIComponent(parsed.username),
  password: decodeURIComponent(parsed.password),
  database: decodeURIComponent(parsed.pathname.slice(1)),
  connectionLimit: configs.runtime === 'cli' ? 10 : 40,
  acquireTimeout: 10_000,
  allowPublicKeyRetrieval: true,
});`,
        useAdapter: true,
      };
    case 'postgresql':
    case 'cockroachdb':
      return {
        adapterPkg: '@prisma/adapter-pg',
        driverPkgs: ['pg@^8.23.1'],
        importLines: [
          `import { PrismaPg } from '@prisma/adapter-pg';`,
          `import pg from 'pg';`,
        ],
        createAdapter: `const pool = new pg.Pool({ connectionString: configs.database });
const adapter = new PrismaPg(pool);`,
        useAdapter: true,
      };
    case 'sqlite':
      return {
        adapterPkg: '@prisma/adapter-better-sqlite3',
        driverPkgs: ['better-sqlite3@^13.2.0'],
        importLines: [
          `import { PrismaBetterSqlite3 } from '@prisma/adapter-better-sqlite3';`,
          `import Database from 'better-sqlite3';`,
        ],
        createAdapter: `const url = configs.database.replace(/^file:/, '');
const adapter = new PrismaBetterSqlite3(new Database(url));`,
        useAdapter: true,
      };
    case 'sqlserver':
      return {
        adapterPkg: '@prisma/adapter-mssql',
        driverPkgs: ['mssql@^12.7.14'],
        importLines: [`import { PrismaMssql } from '@prisma/adapter-mssql';`],
        createAdapter: `const adapter = new PrismaMssql(configs.database);`,
        useAdapter: true,
      };
    case 'mongodb':
      return {
        driverPkgs: [],
        importLines: [],
        createAdapter: '',
        useAdapter: false,
      };
  }
};

export const databaseUrl = (
  db: PrismaDatabase,
  projectName: string,
  password = 'abcde',
): string => {
  switch (db) {
    case 'mysql':
      return `mysql://root:${password}@localhost:3306/${projectName}`;
    case 'postgresql':
      return `postgresql://postgres:${password}@localhost:5432/${projectName}`;
    case 'cockroachdb':
      return `postgresql://root@localhost:26257/${projectName}?sslmode=disable`;
    case 'sqlite':
      return `file:./dev.db`;
    case 'sqlserver':
      return `sqlserver://localhost:1433;database=${projectName};user=sa;password=${password};encrypt=true;trustServerCertificate=true`;
    case 'mongodb':
      return `mongodb://root:${password}@localhost:27017/${projectName}?authSource=admin`;
  }
};

export const generatePrismaSchema = (db: PrismaDatabase): string => {
  if (db === 'mongodb') {
    return `datasource db {
  provider = "mongodb"
}

generator client {
  provider = "prisma-client"
  output   = "../src/generated/prisma"
}

generator json {
  provider  = "prisma-json-types-generator"
  namespace = "PrismaJson"
}

generator aomex {
  provider = "aomex-prisma"
  output   = "../src/generated/aomex/prisma"
}

model article {
  id         String   @id @default(auto()) @map("_id") @db.ObjectId
  title      String
  content    String
  summary    String?
  published  Boolean  @default(false)
  /// [ArticleTags]
  tags       Json?
  created_at DateTime @default(now())
  updated_at DateTime @default(now()) @updatedAt()
}
`;
  }

  const idField =
    db === 'cockroachdb'
      ? 'id         Int      @id @default(sequence())'
      : 'id         Int      @id @default(autoincrement())';

  // SQL Server 不支持 Json；用 String 存序列化后的 tags
  const tagsField =
    db === 'sqlserver'
      ? 'tags       String?'
      : '/// [ArticleTags]\n  tags       Json?';

  // mysql / postgresql 用 Text；其余库普通 String
  const contentField =
    db === 'mysql' || db === 'postgresql'
      ? 'content    String   @db.Text'
      : 'content    String';

  const generators =
    db === 'sqlserver'
      ? `generator client {
  provider = "prisma-client"
  output   = "../src/generated/prisma"
}

generator aomex {
  provider = "aomex-prisma"
  output   = "../src/generated/aomex/prisma"
}`
      : `generator client {
  provider = "prisma-client"
  output   = "../src/generated/prisma"
}

generator json {
  provider  = "prisma-json-types-generator"
  namespace = "PrismaJson"
}

generator aomex {
  provider = "aomex-prisma"
  output   = "../src/generated/aomex/prisma"
}`;

  return `datasource db {
  provider     = "${db}"
  relationMode = "prisma"
}

${generators}

model article {
  ${idField}
  title      String
  ${contentField}
  summary    String?
  published  Boolean  @default(false)
  ${tagsField}
  created_at DateTime @default(now())
  updated_at DateTime @default(now()) @updatedAt()
}
`;
};

export const generatePrismaClient = (db: PrismaDatabase): string => {
  const meta = prismaAdapterMeta(db);
  const clientBlock = meta.useAdapter
    ? `${meta.importLines.join('\n')}
import { configs } from '@/configs';

${meta.createAdapter}

const client = new PrismaClient({
  adapter,
  log: ['warn', 'error'],
});`
    : `const client = new PrismaClient({
  log: ['warn', 'error'],
});`;

  return `import { registerLifecycle } from '@aomex/common';
import { withPrismaTransactionContext } from '@aomex/prisma';
import { PrismaClient } from '@/generated/prisma/client';
${meta.useAdapter ? '' : '\n'}${clientBlock}
// 添加事务上下文，$transaction() 不再需要用tx对象
export const prisma = withPrismaTransactionContext(client);

/**
 * 管理 Prisma 连接生命周期；业务代码仍可 \`import { prisma } from '@/services/prisma.service'\`。
 */
await registerLifecycle({
  onInit: () => prisma.$connect(),
  onDestroy: () => prisma.$disconnect(),
});
`;
};

/** 启用则原样输出，否则整段加 `// `（空行保留） */
const maybeComment = (enabled: boolean, code: string): string => {
  if (enabled) return code;
  return code
    .split('\n')
    .map((line) => (line.length === 0 ? '' : `// ${line}`))
    .join('\n');
};

type ClassicAuthStrategy = Exclude<AuthStrategy, 'oauth2'>;

/**
 * 始终生成 auth 中间件。
 * - 未勾选任何策略：`strategies: {}`
 * - 有勾选：启用的写入；未勾选的仍以注释保留，便于日后解开
 * - `oauth2` 不进入 strategies（授权码登录见 `oauth2.router.ts`）
 */
export const generateAuth = (strategies: AuthStrategy[]): string => {
  const classic = strategies.filter(
    (s): s is ClassicAuthStrategy => s !== 'oauth2',
  );
  const hasOAuth2 = strategies.includes('oauth2');
  const oauth2Note = hasOAuth2
    ? `\n * OAuth2 / OIDC / 微信登录：见各厂商 Service 与 \`src/routers/oauth2.router.ts\`（回调后自行建立 session / JWT / bearer）。`
    : '';

  if (classic.length === 0) {
    const emptyHint = hasOAuth2
      ? '已启用 OAuth / 微信登录集成。'
      : '需要时在脚手架中重新选择，或自行往 `strategies` 添加策略。';
    return `import { Auth } from '@aomex/auth';

/**
 * 尚未启用 Auth 策略（bearer / jwt / api-key / session）。${emptyHint}
 * 路由用法：\`auth.authenticate('bearer' | 'jwt' | 'apiKey' | 'session')\`${oauth2Note}
 */
export const auth = new Auth({
  strategies: {},
});
`;
  }

  const bearer = classic.includes('bearer');
  const jwt = classic.includes('jwt');
  const apiKey = classic.includes('api-key');
  const session = classic.includes('session');
  const needCookie = bearer || jwt || session;
  // Bearer 用 cache 取 userId；查库示例已注释，其余策略暂不依赖 services
  const needServices = bearer;

  const importLines = [
    `import { Auth } from '@aomex/auth';`,
    maybeComment(
      bearer,
      `import { AuthBearerStrategy } from '@aomex/auth/bearer';`,
    ),
    maybeComment(
      jwt,
      `import { AuthJwtStrategy } from '@aomex/auth-jwt-strategy';`,
    ),
    maybeComment(
      apiKey,
      `import { AuthApiKeyStrategy } from '@aomex/auth/api-key';`,
    ),
    maybeComment(
      session,
      `import { AuthSessionStrategy } from '@aomex/auth/session';`,
    ),
    maybeComment(session, `import { cache } from '@/services/cache.service';`),
    maybeComment(
      needCookie,
      `import { CookieKey } from '@/constants/cookie-key';`,
    ),
    maybeComment(needServices, `import { services } from '@/services';`),
  ].filter((line) => line.length > 0);

  const enabledNames = [
    ...(bearer ? ["'bearer'"] : []),
    ...(jwt ? ["'jwt'"] : []),
    ...(apiKey ? ["'apiKey'"] : []),
    ...(session ? ["'session'"] : []),
  ];
  const authNamesHint = enabledNames.join(' | ');

  const sessionDoc = ` *
 * Session：登录 \`await auth.strategy('session').login(ctx, { userId })\`；
 * 登出 \`logout(ctx)\`；防 fixation \`regenerateSessionId(ctx)\`。
 * Cookie 会话须挂载 \`csrf()\`，并配置 \`cors.credentials\` + \`cors.origin\`。`;

  const header = `/**
 * 已启用：${[
   ...(bearer ? ['Bearer'] : []),
   ...(jwt ? ['JWT'] : []),
   ...(apiKey ? ['API Key'] : []),
   ...(session ? ['Session'] : []),
   ...(hasOAuth2 ? ['OAuth2'] : []),
 ].join(' / ')}。未勾选的 Auth 策略仍保留为注释。
 * 路由用法：\`auth.authenticate(${authNamesHint})\`${session ? `\n${sessionDoc}` : ''}${oauth2Note}
 */`;

  const bearerBlock = `/** Bearer：不透明令牌，可随时吊销 */
${maybeComment(
  bearer,
  `bearer: new AuthBearerStrategy({
  async onLoaded(token) {
    const userId = await services.passport.getUserIdByToken(token, true);
    if (!userId) return false;
    // TODO: 按 userId 查询用户记录后返回
    // const user = await services.user.findById(userId);
    // if (!user) return false;
    // return user;
    return { id: userId };
  },
  onAuthorize() {
    return true;
  },
  tokenLoaders: [
    { type: 'header', key: 'authorization' },
    { type: 'cookie', key: CookieKey.ACCESS_TOKEN },
    // SSE / 文件下载等场景无法自定义 Authorization 头时再用
    // { type: 'query', key: 'access_token' },
  ],
}),`,
)}`;

  const jwtBlock = `/** JWT：无状态令牌 */
${maybeComment(
  jwt,
  `jwt: new AuthJwtStrategy({
  secret: process.env['JWT_SECRET'] || 'change-me-in-production',
  async onVerified(payload: { userId: number }) {
    // TODO: 按 userId 查询用户记录后返回
    // const user = await services.user.findById(payload.userId);
    // if (!user) return false;
    // return user;
    return { id: payload.userId };
  },
  onAuthorize() {
    return true;
  },
  tokenLoaders: [
    { type: 'header', key: 'authorization' },
    { type: 'cookie', key: CookieKey.ACCESS_TOKEN },
    // SSE / 文件下载等场景无法自定义 Authorization 头时再用
    // { type: 'query', key: 'access_token' },
  ],
}),`,
)}`;

  const apiKeyBlock = `/** API Key：默认从 x-api-key 读取 */
${maybeComment(
  apiKey,
  `apiKey: new AuthApiKeyStrategy({
  async onLoaded(apiKey) {
    if (!apiKey) return false;
    // TODO: 按 apiKey 查询应用身份后返回
    // const app = await services.app.findByApiKey(apiKey);
    // if (!app) return false;
    // return app;
    return { apiKey };
  },
  onAuthorize() {
    return true;
  },
  keyLoaders: [{ type: 'header', key: 'x-api-key' }],
}),`,
)}`;

  const sessionBlock = `/** Session：Cookie 存 sessionId，数据在 cache（如 Redis） */
${maybeComment(
  session,
  `session: new AuthSessionStrategy({
  store: cache,
  cookie: {
    name: CookieKey.SESSION_ID,
    maxAge: 60 * 60 * 24 * 7, // 秒；同时作为缓存 TTL
    httpOnly: true,
    sameSite: 'lax',
    // secure: true, // 仅 HTTPS
  },
  sliding: true,
  async onLoaded(data: { userId: number }) {
    // TODO: 按 userId 查询用户记录后返回
    // const user = await services.user.findById(data.userId);
    // if (!user) return false;
    // return user;
    return { id: data.userId };
  },
  onAuthorize() {
    return true;
  },
}),`,
)}`;

  const indentStrategies = (block: string) =>
    block
      .split('\n')
      .map((line) => (line.length ? `    ${line}` : ''))
      .join('\n');

  return `${importLines.join('\n')}

${header}
export const auth = new Auth({
  strategies: {
${indentStrategies(bearerBlock)}

${indentStrategies(jwtBlock)}

${indentStrategies(apiKeyBlock)}

${indentStrategies(sessionBlock)}
  },
});
`;
};

const oauthConfigPath = (meta: OAuth2PresetMeta): string => {
  // wechat-mini → configs.oauth.wechatMini
  const key = meta.serviceKey;
  return `configs.oauth.${key}`;
};

const oauth2ClientOptions = (meta: OAuth2PresetMeta): string => {
  const redirect = `(ctx) => \`\${ctx.request.origin}/oauth/${meta.pathSegment}/callback\``;
  const store = `cache`;
  const cfg = oauthConfigPath(meta);
  const fromConfig = meta.configFields
    .map((f) => `${f.key}: ${cfg}.${f.key},`)
    .join('\n      ');
  switch (meta.ctor) {
    case 'wechat-open':
      return `{
      ${fromConfig}
      redirectUri: ${redirect},
      store: ${store},
      scopes: ['snsapi_login'],
    }`;
    case 'wecom':
      return `{
      ${fromConfig}
      redirectUri: ${redirect},
      store: ${store},
      scopes: ['snsapi_base'],
    }`;
    case 'wechat-mini':
      return `{
      ${fromConfig}
      store: ${store},
    }`;
    case 'google-identity':
      return `{
      ${fromConfig}
    }`;
    default:
      return `{
      ${fromConfig}
      redirectUri: ${redirect},
      store: ${store},
    }`;
  }
};

/** EnvSecrets 中 OAuth 相关字段（仅已选厂商） */
export const generateOAuthEnvSecretsFields = (
  presets: OAuth2Preset[],
): string => {
  const keys = new Set<string>();
  for (const meta of oauth2PresetMetas(presets)) {
    for (const key of meta.envKeys) keys.add(key);
  }
  if (keys.size === 0) return '';
  return [...keys].map((k) => `  ${k}: string;`).join('\n') + '\n';
};

/** AppConfig.oauth 类型块；无预设时返回空字符串 */
export const generateOAuthAppConfigType = (presets: OAuth2Preset[]): string => {
  const metas = oauth2PresetMetas(presets);
  if (metas.length === 0) return '';
  const providers = metas
    .map((meta) => {
      const fields = meta.configFields
        .map((f) => `    ${f.key}: string;`)
        .join('\n');
      return `  ${meta.serviceKey}: {\n${fields}\n  };`;
    })
    .join('\n');
  return `  oauth: {\n${providers}\n  };\n`;
};

/**
 * 各环境 AppConfig.oauth 赋值（仅已选厂商）。
 * 密钥一律 `secrets(...)` required 读取。
 */
export const generateOAuthAppConfigValue = (
  presets: OAuth2Preset[],
  _mode: 'local' | 'deploy' = 'deploy',
): string => {
  const metas = oauth2PresetMetas(presets);
  if (metas.length === 0) return '';
  const providers = metas
    .map((meta) => {
      const fields = meta.configFields
        .map((f) => `      ${f.key}: secrets('${f.env}'),`)
        .join('\n');
      return `    ${meta.serviceKey}: {\n${fields}\n    },`;
    })
    .join('\n');
  return `  oauth: {\n${providers}\n  },\n`;
};

/** `@aomex-contrib/foo` → GitHub packages 目录 */
const aomexContribPackageDocsUrl = (npmPackage: string): string => {
  const name = npmPackage.replace(/^@aomex-contrib\//, '');
  return `https://github.com/aomex/aomex-contrib/tree/main/packages/${name}`;
};

/** 单个登录集成 Service（一厂商一文件） */
export const generateOAuth2Service = (preset: OAuth2Preset): string => {
  const meta = OAUTH2_PRESET_META[preset];
  const docsUrl = aomexContribPackageDocsUrl(meta.npmPackage);
  if (meta.kind === 'wechat-mini') {
    return `import { Service } from '@aomex/common';
import { ${meta.className} } from '${meta.npmPackage}';
import { cache } from '@/services/cache.service';
import { configs } from '@/configs';

/**
 * ${meta.label}（非 OAuth2；\`code2Session\` / 手机号）。
 * @see ${docsUrl}
 */
export default class ${meta.serviceClassName} extends Service {
  protected readonly auth = new ${meta.className}(${oauth2ClientOptions(meta)});

  /** \`wx.login\` code → openid / session_key */
  code2Session(code: string) {
    return this.auth.code2Session(code);
  }

  /** 新版手机号组件 code → 手机号 */
  getPhoneNumber(code: string) {
    return this.auth.getPhoneNumber(code);
  }
}
`;
  }

  if (meta.kind === 'google-identity') {
    return `import { Service } from '@aomex/common';
import { ${meta.className} } from '${meta.npmPackage}';
import { configs } from '@/configs';

/**
 * ${meta.label}（非 redirect OAuth2；前端 GIS 交 credential / token / code）。
 * @see ${docsUrl}
 */
export default class ${meta.serviceClassName} extends Service {
  protected readonly auth = new ${meta.className}(${oauth2ClientOptions(meta)});

  /** Sign In With Google / One Tap 的 \`credential\`（id_token）验签 */
  verifyCredential(credential: string) {
    return this.auth.verifyCredential(credential);
  }

  /** \`initTokenClient\` 拿到的 access_token → userinfo */
  fetchUserInfo(accessToken: string) {
    return this.auth.fetchUserInfo(accessToken);
  }

  /** \`initCodeClient\` 的 auth-code 换票（需 clientSecret） */
  exchangeAuthCode(code: string) {
    return this.auth.exchangeAuthCode(code);
  }
}
`;
  }

  return `import { Service } from '@aomex/common';
import type { WebContext } from '@aomex/web';
import { ${meta.className} } from '${meta.npmPackage}';
import { cache } from '@/services/cache.service';
import { configs } from '@/configs';

/**
 * ${meta.label} OAuth2 / OIDC 授权码客户端（PKCE；\`@aomex-contrib\`）。
 * 回调后自行建立登录态（session / JWT / bearer）。
 * @see ${docsUrl}
 */
export default class ${meta.serviceClassName} extends Service {
  protected readonly oauth = new ${meta.className}(${oauth2ClientOptions(meta)});

  oauthRedirect(ctx: WebContext) {
    return this.oauth.redirect(ctx);
  }

  oauthCallback(ctx: WebContext) {
    return this.oauth.callback(ctx);
  }
}
`;
};

/** 登录集成 Service 文件：相对路径 → 内容（仅已选厂商） */
export const generateOAuth2Services = (
  presets: OAuth2Preset[],
): Record<string, string> => {
  const out: Record<string, string> = {};
  for (const meta of oauth2PresetMetas(presets)) {
    out[`src/services/${meta.serviceFile}`] = generateOAuth2Service(meta.id);
  }
  return out;
};

const oauth2RouteBlock = (m: OAuth2PresetMeta): string => {
  const cb =
    m.callbackMethod === 'post'
      ? `router.post('/${m.pathSegment}/callback', {
  docs: { showInOpenapi: false },
  action: async (ctx) => {
    const profile = await services.${m.serviceKey}.oauthCallback(ctx);
    // TODO: 落库 / 建立登录态（session.login / jwt.signature / passport.setUserIdInToken）
    ctx.send(profile);
  },
});`
      : `router.get('/${m.pathSegment}/callback', {
  docs: { showInOpenapi: false },
  action: async (ctx) => {
    const profile = await services.${m.serviceKey}.oauthCallback(ctx);
    // TODO: 落库 / 建立登录态（session.login / jwt.signature / passport.setUserIdInToken）
    ctx.send(profile);
  },
});`;
  return `/** ${m.label} — pnpm add ${m.npmPackage} */
router.get('/${m.pathSegment}', {
  docs: { showInOpenapi: false },
  action: async (ctx) => {
    await services.${m.serviceKey}.oauthRedirect(ctx);
  },
});

${cb}`;
};

/** `/oauth/:provider` 发起登录 + callback（仅已选厂商） */
export const generateOAuth2Router = (
  presets: OAuth2Preset[],
): string | null => {
  const metas = oauth2PresetMetas(presets).filter((m) => m.kind === 'oauth2');
  if (metas.length === 0) return null;
  const routes = metas.map((meta) => oauth2RouteBlock(meta)).join('\n\n');

  return `import { Router } from '@aomex/web';
import { services } from '@/services';

/**
 * OAuth2 / OIDC 授权码登录。
 * 回调后自行建立 session / JWT / bearer。
 */
export const router = new Router({ prefix: '/oauth' });

${routes}
`;
};

/** 微信小程序登录路由（\`POST /wechat-mini/login|phone\`） */
export const generateWechatMiniRouter = (): string => {
  return `import { body, Router } from '@aomex/web';
import { rule } from '@aomex/common';
import { services } from '@/services';

export const router = new Router({ prefix: '/wechat-mini' });

router.post('/login', {
  docs: { showInOpenapi: false },
  mount: [body({ code: rule.string() })],
  action: async (ctx) => {
    const session = await services.wechatMini.code2Session(ctx.body.code);
    // TODO: 落库 / 建立登录态；session_key 仅服务端使用，勿下发前端
    ctx.send({ openid: session.openid, unionid: session.unionid });
  },
});

router.post('/phone', {
  docs: { showInOpenapi: false },
  mount: [body({ code: rule.string() })],
  action: async (ctx) => {
    const phone = await services.wechatMini.getPhoneNumber(ctx.body.code);
    // TODO: 绑定手机号
    ctx.send(phone);
  },
});
`;
};

/** Google GIS 登录路由（\`POST /google-identity/credential|userinfo|auth-code\`） */
export const generateGoogleIdentityRouter = (): string => {
  return `import { body, Router } from '@aomex/web';
import { rule } from '@aomex/common';
import { services } from '@/services';

export const router = new Router({ prefix: '/google-identity' });

router.post('/credential', {
  docs: { showInOpenapi: false },
  mount: [body({ credential: rule.string() })],
  action: async (ctx) => {
    const claims = await services.googleIdentity.verifyCredential(
      ctx.body.credential,
    );
    // TODO: 落库 / 建立登录态（session.login / jwt.signature / passport.setUserIdInToken）
    ctx.send(claims);
  },
});

router.post('/userinfo', {
  docs: { showInOpenapi: false },
  mount: [body({ accessToken: rule.string() })],
  action: async (ctx) => {
    const profile = await services.googleIdentity.fetchUserInfo(
      ctx.body.accessToken,
    );
    // TODO: 落库 / 建立登录态
    ctx.send(profile);
  },
});

router.post('/auth-code', {
  docs: { showInOpenapi: false },
  mount: [body({ code: rule.string() })],
  action: async (ctx) => {
    const token = await services.googleIdentity.exchangeAuthCode(ctx.body.code);
    // TODO: 落库 / 建立登录态；有 id_token 时可再 verifyCredential
    ctx.send(token);
  },
});
`;
};

/** 需要密钥的 logger 出口 */
const loggerNeedsSecrets = (transports: LoggerTransport[]): boolean =>
  transports.includes('webhook') ||
  transports.includes('sentry') ||
  transports.includes('telegram');

/** EnvSecrets 中 logger 相关字段 */
export const generateLoggerEnvSecretsFields = (
  transports: LoggerTransport[],
): string => {
  const lines: string[] = [];
  if (transports.includes('webhook')) lines.push('  LOG_WEBHOOK_URL: string;');
  if (transports.includes('sentry')) lines.push('  SENTRY_DSN: string;');
  if (transports.includes('telegram')) {
    lines.push('  TELEGRAM_BOT_TOKEN: string;');
    lines.push('  TELEGRAM_CHAT_ID: string;');
  }
  return lines.length ? lines.join('\n') + '\n' : '';
};

/** AppConfig.logger 类型块；无密钥出口时返回空 */
export const generateLoggerAppConfigType = (
  transports: LoggerTransport[],
): string => {
  if (!loggerNeedsSecrets(transports)) return '';
  const fields: string[] = [];
  if (transports.includes('webhook')) fields.push('    webhookUrl: string;');
  if (transports.includes('sentry')) fields.push('    sentryDsn: string;');
  if (transports.includes('telegram')) {
    fields.push('    telegram: {');
    fields.push('      botToken: string;');
    fields.push('      chatId: string;');
    fields.push('    };');
  }
  return `  logger: {\n${fields.join('\n')}\n  };\n`;
};

/** 各环境 AppConfig.logger 赋值 */
export const generateLoggerAppConfigValue = (
  transports: LoggerTransport[],
): string => {
  if (!loggerNeedsSecrets(transports)) return '';
  const fields: string[] = [];
  if (transports.includes('webhook')) {
    fields.push(`    webhookUrl: secrets('LOG_WEBHOOK_URL'),`);
  }
  if (transports.includes('sentry')) {
    fields.push(`    sentryDsn: secrets('SENTRY_DSN'),`);
  }
  if (transports.includes('telegram')) {
    fields.push(`    telegram: {`);
    fields.push(`      botToken: secrets('TELEGRAM_BOT_TOKEN'),`);
    fields.push(`      chatId: secrets('TELEGRAM_CHAT_ID'),`);
    fields.push(`    },`);
  }
  return `  logger: {\n${fields.join('\n')}\n  },\n`;
};

export const generateLogger = (transports: LoggerTransport[]): string => {
  const imports = new Set<string>(['Logger']);
  const entries: string[] = [];
  const needsConfigs = loggerNeedsSecrets(transports);

  if (transports.includes('console')) {
    imports.add('ConsoleTransport');
    entries.push(`    {
      transport: new ConsoleTransport(),
      level: 'debug',
    },`);
  }

  if (transports.includes('file')) {
    imports.add('FileTransport');
    entries.push(`    {
      transport: new FileTransport(),
      level: 'error',
    },`);
  }

  if (transports.includes('stream')) {
    imports.add('StreamTransport');
    entries.push(`    {
      transport: new StreamTransport({
        stream: process.stdout,
        format: 'text',
      }),
      level: 'info',
    },`);
  }

  if (transports.includes('webhook')) {
    imports.add('WebhookTransport');
    entries.push(`    {
      transport: new WebhookTransport({
        url: configs.logger.webhookUrl || 'https://example.com/hook',
      }),
      level: 'error',
      disabled: !configs.logger.webhookUrl,
    },`);
  }

  const extraImports: string[] = [];
  if (needsConfigs) {
    extraImports.push(`import { configs } from '@/configs';`);
  }

  if (transports.includes('sentry')) {
    extraImports.push(
      `import { SentryTransport } from '@aomex/logger-sentry-transport';`,
    );
    entries.push(`    {
      transport: new SentryTransport({
        dsn: configs.logger.sentryDsn,
      }),
      level: 'error',
      disabled: !configs.logger.sentryDsn,
    },`);
  }

  if (transports.includes('telegram')) {
    extraImports.push(
      `import { TelegramTransport } from '@aomex/logger-telegram-transport';`,
    );
    entries.push(`    {
      transport: new TelegramTransport({
        botToken: configs.logger.telegram.botToken,
        chatId: configs.logger.telegram.chatId,
      }),
      level: 'error',
      disabled: !configs.logger.telegram.botToken,
    },`);
  }

  const importLine = `import {\n  ${[...imports].join(',\n  ')},\n} from '@aomex/logger';`;

  return `${importLine}
${extraImports.join('\n')}

export const logger = new Logger({
  cleanStack: true,
  transports: [
${entries.join('\n')}
  ],
});
`;
};

const openapiInfoDescription = () =>
  `
# API

> Type-safe API powered by aomex：路由、中间件、校验、文档一站式可观测。

## Capabilities

| 模块 | 说明 |
| --- | --- |
| **Routers** | 声明式路由与参数校验 |
| **Middleware** | 链式组合，可观测可复用 |
| **OpenAPI** | 由源码自动生成，与实现同步 |

## Quick Start

\`\`\`bash
pnpm dev
# 打开本页即可调试接口
\`\`\`

---

*Built with [aomex](https://aomex.js.org) · Type-safe · Production-ready*
`.trim();

const asyncapiInfoDescription = () =>
  `
# AsyncAPI

> WebSocket Channel 文档由 \`src/channels\` 源码生成，与实现同步。

## Capabilities

| 模块 | 说明 |
| --- | --- |
| **Channels** | \`*.channel.ts\` 声明事件、payload、emit |
| **AsyncAPI** | 由 \`@aomex/asyncapi-generator\` 自动生成 |

## Quick Start

\`\`\`bash
pnpm start
# 打开本页即可浏览 Channel 契约
\`\`\`

---

*Built with [aomex](https://aomex.js.org) · Type-safe · Production-ready*
`.trim();

const OPENAPI_MD_FILENAME = 'openapi.md';
const ASYNCAPI_MD_FILENAME = 'asyncapi.md';

const docsMiddlewareImports = `import { generateOpenapi } from '@aomex/openapi-generator';
import { readFileSync } from 'node:fs';
import { app } from '@/web';`;

const docsInfoBlock = (projectName: string) => `info: {
          title: '${projectName}',
          // 支持 Markdown（内容见项目根目录 ${OPENAPI_MD_FILENAME}）
          description: readFileSync('./${OPENAPI_MD_FILENAME}', 'utf8'),
        }`;

const docsTagsBlock = (language: DefaultLanguage) => {
  const t = scaffoldText(language);
  return `tags: [
          {
            name: '${t.articleTag}',
            description: '${t.articleTagDesc}',
          },
          {
            name: '${t.systemTag}',
            description: '${t.systemTagDesc}',
          },
        ]`;
};

/** WebSocket 心跳 Channel */
export const generatePingChannel =
  (): string => `import { rule } from '@aomex/common';
import { Channel, emit, payload } from '@aomex/websocket';

export const channel = new Channel();

channel.on('ping', {
  mount: [
    payload({
      at: rule.int().optional(),
    }),
    emit({
      event: 'pong',
      description: '心跳响应',
      data: {
        at: rule.int(),
      },
    }),
  ],
  action: async (ctx) => {
    await ctx.send('pong', { at: ctx.payload.at ?? Date.now() });
  },
});
`;

/** WebSocket 房间聊天 Channel（专场示例） */
export const generateChatChannel =
  (): string => `import { rule } from '@aomex/common';
import { Channel, emit, payload } from '@aomex/websocket';

export const channel = new Channel();

channel.on('room.join', {
  mount: [
    payload({
      roomId: rule.string(),
    }),
    emit({
      event: 'room.joined',
      description: '进房成功',
      data: {
        roomId: rule.string(),
        clientId: rule.string(),
      },
    }),
  ],
  action: async (ctx) => {
    const { roomId } = ctx.payload;
    await ctx.client.join(roomId);
    await ctx.send('room.joined', { roomId, clientId: ctx.client.id });
  },
});

channel.on('chat.send', {
  mount: [
    payload({
      roomId: rule.string(),
      text: rule.string().length({ max: 2000 }),
    }),
    emit({
      event: 'chat.message',
      description: '房间内聊天消息',
      data: {
        from: rule.string(),
        text: rule.string(),
      },
    }),
  ],
  action: async (ctx) => {
    const { roomId, text } = ctx.payload;
    await ctx.room(roomId).send(
      'chat.message',
      { from: ctx.client.id, text },
      { except: ctx.client },
    );
  },
});
`;

/** 滥用计数 / IP 封禁（HTTP + WebSocket 共用） */
export const generateAbuse = (opts?: { websocket?: boolean }): string => {
  const socketEvents = `    {
      strategy: 'socket-events',
      events: [/^(?:admin|debug|internal|system|exec|eval)(?:\\.|$)/i],
      limit: 1,
      window: '1 hour',
      blockFor: '1 week',
    },`;
  const socketEventsBlock = opts?.websocket
    ? socketEvents
    : socketEvents
        .split('\n')
        .map((line) =>
          line.startsWith('    ')
            ? `    // ${line.slice(4)}`
            : `    // ${line}`,
        )
        .join('\n');

  return `import { Abuse } from '@aomex/abuse';
import { cache } from '@/services/cache.service';

/**
 * HTTP 默认挂载；有 WebSocket 时再挂 \`abuse.socket()\`，共用封禁态。
 * 业务侧可调用 \`abuse.ipAbuse\` / \`abuse.userAbuse\` / \`abuse.blockIP\`。
 */
export const abuse = new Abuse({
  store: cache,
  strategies: [
    {
      strategy: 'http-honeypot',
      paths: [
        // 文档 / API 探测（swagger/redoc 加边界，避免误伤 \`/swagger-\${secret}\`）
        /^\\/(?:src|api-docs|graphql|graphiql|openapi\\.json|swagger(?:-ui)?(?=\\/|$|\\.|\\?)|redoc(?=\\/|$|\\.|\\?))/i,
        // PHP / CMS / 管理后台
        /^\\/(?:admin|wp-|wordpress|phpmyadmin|adminer|phpinfo|cgi-bin|[^/]+\\.php)/i,
        // 敏感文件 / 版本库 / 配置泄露
        '/.*/**',
        /^\\/(?:id_rsa|web\\.config|composer\\.json|package\\.json|docker-compose)/i,
        // Java / 运维面板
        /^\\/(?:actuator|jolokia|heapdump|nacos|solr|jenkins|jmx-console|server-status|server-info)/i,
        // 路由器 / 框架调试
        /^\\/(?:boaform|hnap1|vendor\\/phpunit|_ignition|telescope)/i,
        // 假静态资源 / 源码泄露探测
        /^\\/(?:asset|static|theme|image|css|img|dump)(?:\\/|$)/i,
      ],
      limit: 1,
      window: '1 hour',
      blockFor: '1 week',
    },

    {
      strategy: 'http-error',
      statusCodes: [400, 401, 403, 404, 413, 429],
      limit: 50,
      window: '20 minutes',
      blockFor: '1 day',
    },

    // rule 校验失败（422）单独计数，阈值更松，避免误伤正常表单试错
    {
      strategy: 'http-error',
      statusCodes: [422],
      limit: 200,
      window: '20 minutes',
      blockFor: '1 day',
    },

    // WebSocket 事件蜜罐（仅 abuse.socket() 生效）
${socketEventsBlock}

    // 业务上报 IP 滥用：abuse.ipAbuse(ip, reason)
    // {
    //   strategy: 'ip-abuse',
    //   reason: 'reason1',
    //   limit: 20,
    //   window: '1 hour',
    //   blockFor: '1 day',
    // },

    // {
    //   strategy: 'ip-abuse',
    //   reason: 'reason2',
    //   limit: 20,
    //   window: '1 hour',
    //   blockFor: '1 day',
    // },

    // 业务上报用户滥用：abuse.userAbuse(id, reason)；启用时须配置 onBanUser 写库封号
    // {
    //   strategy: 'user-abuse',
    //   reason: 'reason1',
    //   limit: 10,
    //   window: '1 hour',
    //   banFor: '1 day',
    // },

    // {
    //   strategy: 'user-abuse',
    //   reason: 'reason2',
    //   limit: 10,
    //   window: '1 hour',
    //   banFor: '1 day',
    // },
  ],
});
`;
};

/** WebsocketApp 独立模块（HTTP 入口只 attach 一次） */
export const generateWs = (opts: {
  language: DefaultLanguage;
  withAccessLog: boolean;
  withAsyncTrace?: boolean;
}): string => {
  const imports = [
    `import { WebsocketApp, channels } from '@aomex/websocket';`,
    `import { WsTransport } from '@aomex/websocket-ws-transport';`,
    `import { RedisHub } from '@aomex/websocket-redis-hub';`,
    `import { websocketRateLimit } from '@aomex/rate-limit/websocket';`,
    `import { configs } from '@/configs';`,
    `import { cache } from '@/services/cache.service';`,
    `import { logger } from '@/services/logger.service';`,
    `import { abuse } from '@/middleware/abuse.md';`,
  ];
  const mounts: string[] = [];

  if (opts.withAccessLog) {
    imports.push(`import { wsAccessLog } from '@/middleware/access-log.md';`);
    mounts.push(`    wsAccessLog,`);
  }
  mounts.push(`    abuse.socket(),`);
  mounts.push(`    websocketRateLimit({
      store: cache,
      limit: 60,
      window: '10s',
    }),`);
  if (opts.withAsyncTrace) {
    imports.push(`import { socketSlowTrace } from '@/middleware/trace.md';`);
    mounts.push(`    socketSlowTrace,`);
  }
  mounts.push(`    channels('./src/channels'),`);

  return `${imports.join('\n')}

/**
 * 与 WebApp 同级的 WebSocket 应用。
 * 只在 HTTP 入口 attach 一次；路由 / console 可 import 本模块用 ws.room / ws.all 推送。
 * RedisHub：多机 / console 跨进程推送须与 Web 共用同一 Redis 与 channel 前缀。
 */
export const ws = new WebsocketApp({
  logger,
  language: { mode: 'fixed', language: '${opts.language}' },
  path: '/ws',
  transport: new WsTransport({
    // 心跳间隔（毫秒）；\`0\` 关闭
    heartbeatInterval: 30_000,
    // permessage-deflate（帧级压缩）；高并发 / CPU 紧张时可关
    perMessageDeflate: true,
  }),
  hub: new RedisHub(configs.redis),
  mount: [
${mounts.join('\n')}
  ],
});
`;
};

/** Websocket 平台：AsyncAPI UI（与 OpenAPI docs.md.ts 并存） */
export const generateAsyncapiDocsMiddleware = (
  projectName: string,
  docsPathSecret: string,
): {
  filename: string;
  content: string;
  markdown: { filename: string; content: string };
} => ({
  filename: 'asyncapi.md.ts',
  markdown: {
    filename: ASYNCAPI_MD_FILENAME,
    content: asyncapiInfoDescription() + '\n',
  },
  content: `import { asyncapiUI } from '@aomex/asyncapi-ui';
import { generateAsyncapi } from '@aomex/asyncapi-generator';
import { readFileSync } from 'node:fs';

// 随机路径：降低被扫到后滥用文档接口的风险；生产环境会 skip
export const asyncapiDocs = asyncapiUI({
  uriPrefix: '/asyncapi-${docsPathSecret}',
  asyncapi: () => {
    return generateAsyncapi({
      channels: './src/channels',
      docs: {
        asyncapi: '3.1.0',
        info: {
          title: '${projectName}',
          // 支持 Markdown（内容见项目根目录 ${ASYNCAPI_MD_FILENAME}）
          description: readFileSync('./${ASYNCAPI_MD_FILENAME}', 'utf8'),
        },
        servers: {
          local: {
            host: 'localhost:3000',
            protocol: 'ws',
            pathname: '/ws',
          },
        },
      },
    });
  },
});
`,
});

export const generateDocsMiddleware = (
  docsUI: DocsUI,
  projectName: string,
  docsPathSecret: string,
  language: DefaultLanguage = 'zh-CN',
): {
  filename: string;
  content: string;
  markdown: { filename: string; content: string };
} | null => {
  if (docsUI === 'none') return null;

  const markdown = {
    filename: OPENAPI_MD_FILENAME,
    content: openapiInfoDescription() + '\n',
  };
  const infoBlock = docsInfoBlock(projectName);
  const serversBlock = `servers: [{ url: 'http://localhost:3000', description: 'Local' }]`;

  if (docsUI === 'swagger') {
    return {
      filename: 'docs.md.ts',
      markdown,
      content: `import { swaggerUI } from '@aomex/swagger-ui';
${docsMiddlewareImports}

// 随机路径：降低被扫到后滥用文档接口的风险；生产环境会 skip
export const docs = swaggerUI({
  uriPrefix: '/swagger-${docsPathSecret}',
  openapi: () => {
    return generateOpenapi({
      routers: './src/routers',
      app,
      docs: {
        openapi: '3.2.1',
        ${infoBlock},
        ${serversBlock},
      },
    });
  },
});
`,
    };
  }

  if (docsUI === 'redoc') {
    return {
      filename: 'docs.md.ts',
      markdown,
      content: `import { redocUI } from '@aomex/redoc-ui';
${docsMiddlewareImports}

// 随机路径：降低被扫到后滥用文档接口的风险；生产环境会 skip
export const docs = redocUI({
  uriPrefix: '/redoc-${docsPathSecret}',
  openapi: () => {
    return generateOpenapi({
      routers: './src/routers',
      app,
      docs: {
        openapi: '3.2.1',
        ${infoBlock},
        ${serversBlock},
      },
    });
  },
});
`,
    };
  }

  return {
    filename: 'docs.md.ts',
    markdown,
    content: `import { scalarUI } from '@aomex/scalar-ui';
${docsMiddlewareImports}

// 随机路径：降低被扫到后滥用文档接口的风险；生产环境会 skip
export const docs = scalarUI({
  uriPrefix: '/scalar-${docsPathSecret}',
  openapi: () => {
    return generateOpenapi({
      routers: './src/routers',
      app,
      docs: {
        openapi: '3.2.1',
        ${infoBlock},
        ${serversBlock},
        ${docsTagsBlock(language)},
      },
    });
  },
});
`,
  };
};

const pluginImport = (plugin: WebPlugin): string => {
  switch (plugin) {
    case 'cors':
      return `import { cors } from '@aomex/cors';`;
    case 'etag':
      return `import { etag } from '@aomex/etag';`;
    case 'helmet':
      return `import { helmet } from '@aomex/helmet';`;
    case 'compress':
      return `import { compress } from '@aomex/compress';`;
    case 'response-time':
      return `import { responseTime } from '@aomex/response-time';`;
    case 'pretty-json':
      return `import { prettyJson } from '@aomex/pretty-json';`;
    case 'rate-limit':
      return `import { rateLimit } from '@aomex/rate-limit';
import { cache } from '@/services/cache.service';`;
    case 'access-log':
      return `import { httpAccessLog } from '@/middleware/access-log.md';`;
    case 'async-trace':
      return `import { httpSlowTrace } from '@/middleware/trace.md';`;
    case 'csrf':
      return `import { csrf } from '@aomex/csrf';`;
  }
};

const pluginMount = (plugin: WebPlugin): string => {
  switch (plugin) {
    case 'cors':
      return `    cors({
      origin: ['*.example.com'],
      allowLocalhost: configs.environment === 'development',
      // 前端请求需携带 Cookies 时解开
      // credentials: true,
      // 开启 credentials 后必须限制 origin（禁止 *）；仅此不能防 CSRF
      // Cookie 会话（如 Session 鉴权）请再挂载 @aomex/csrf 做双提交校验
    }),`;
    case 'etag':
      return `    etag(),`;
    case 'helmet':
      return `    helmet(),`;
    case 'compress':
      return `    // 生产亦可交给 nginx gzip / brotli
    compress(),`;
    case 'response-time':
      return `    responseTime(),`;
    case 'pretty-json':
      return `    prettyJson(),`;
    case 'rate-limit':
      return `    // 生产亦可交给 nginx limit_req / limit_conn
    rateLimit({
      store: cache,
    }),`;
    case 'access-log':
      return `    httpAccessLog.skip(configs.environment === 'production'),`;
    case 'async-trace':
      return `    httpSlowTrace,`;
    case 'csrf':
      // 双提交 Cookie：前端读 Cookie csrfToken，写入请求头 x-csrf-token
      return `    csrf(),`;
  }
};

/** 中间件挂载顺序（越靠前越外层） */
const PLUGIN_ORDER: WebPlugin[] = [
  'access-log',
  'response-time',
  'cors',
  'csrf',
  'rate-limit',
  // compress 只需在 etag 之前（出站先签明文再压）；可靠前，不依赖 httpSlowTrace/prettyJson
  'compress',
  'etag',
  'async-trace',
  'pretty-json',
  'helmet',
];

/** 未勾选时仍以注释写入，并提示优先用 nginx */
const NGINX_PREFERRED_PLUGINS: readonly WebPlugin[] = [
  'rate-limit',
  'compress',
];

const nginxPreferredMount = (
  plugin: 'compress' | 'rate-limit',
  enabled: boolean,
): string => {
  if (enabled) return pluginMount(plugin);
  if (plugin === 'compress') {
    return `    // 优先用 nginx gzip / brotli；确需 Node 层再解开并：pnpm add @aomex/compress
    // compress(),`;
  }
  return `    // 优先用 nginx limit_req / limit_conn；确需 Node 层再解开并：pnpm add @aomex/rate-limit
    // rateLimit({ store: cache }),`;
};

export const generateWeb = (opts: {
  plugins: WebPlugin[];
  docsUI: DocsUI;
  language: DefaultLanguage;
  /** 集群方案 */
  cluster: ClusterStrategy;
  /** 启用 Websocket 平台时挂 WebsocketApp */
  websocket: boolean;
  /** 启用 Websocket 平台时挂 AsyncAPI UI */
  asyncapiDocs: boolean;
}): string => {
  const useClusterListen = opts.cluster === 'cluster-listen';
  const enabled = new Set(opts.plugins);
  const ordered = PLUGIN_ORDER.filter(
    (p) => enabled.has(p) || NGINX_PREFERRED_PLUGINS.includes(p),
  );
  const webImportNames = [
    ...(useClusterListen ? (['clusterListen'] as const) : []),
    'routers',
    'WebApp',
  ];
  const webImports = `import { ${webImportNames.join(', ')} } from '@aomex/web';
// import { envelope } from '@aomex/web';`;
  const imports = [
    webImports,
    `import { globalErrorRewrite } from '@/middleware/format-error.md';`,
    ...ordered.filter((p) => enabled.has(p)).map((p) => pluginImport(p)),
  ];
  imports.push(`import { abuse } from '@/middleware/abuse.md';`);
  if (opts.websocket) {
    imports.push(`import { ws } from '@/ws';`);
  }

  const mounts = ordered.map((p) =>
    p === 'compress' || p === 'rate-limit'
      ? nginxPreferredMount(p, enabled.has(p))
      : pluginMount(p),
  );

  // abuse.web：紧跟 access-log（有则），否则最前；有 WS 时与 abuse.socket() 共用封禁态
  {
    const accessIdx = mounts.findIndex((m) => m.includes('httpAccessLog'));
    const insertAt = accessIdx >= 0 ? accessIdx + 1 : 0;
    mounts.splice(insertAt, 0, `    abuse.web(),`);
  }

  // globalErrorRewrite：紧跟 etag（有则），否则 cors / responseTime 之后
  {
    const etagIdx = mounts.findIndex((m) => m.includes('etag('));
    const corsIdx = mounts.findIndex((m) => m.includes('cors('));
    const responseTimeIdx = mounts.findIndex((m) =>
      m.includes('responseTime('),
    );
    const insertAt =
      etagIdx >= 0
        ? etagIdx + 1
        : corsIdx >= 0
          ? corsIdx + 1
          : responseTimeIdx >= 0
            ? responseTimeIdx + 1
            : 0;
    mounts.splice(insertAt, 0, `    globalErrorRewrite,`);
  }

  const docsMounts: string[] = [];
  if (opts.docsUI !== 'none') {
    imports.push(`import { docs } from '@/middleware/docs.md';`);
    docsMounts.push(`    docs.skip(configs.environment === 'production'),`);
  }
  if (opts.asyncapiDocs) {
    imports.push(`import { asyncapiDocs } from '@/middleware/asyncapi.md';`);
    docsMounts.push(
      `    asyncapiDocs.skip(configs.environment === 'production'),`,
    );
  }

  // 文档 UI 挂在 helmet 之前（与官方模板一致）
  if (docsMounts.length > 0) {
    const helmetIdx = mounts.findIndex((m) => m.includes('helmet('));
    if (helmetIdx >= 0) {
      mounts.splice(helmetIdx, 0, ...docsMounts);
    } else {
      mounts.push(...docsMounts);
    }
  }

  const httpChain = opts.websocket
    ? `const server = app.http({
  // 对应 nginx upstream.keepalive_timeout=60s
  // 注意 nginx upstream.keepalive=N 必须主动配置，否则无法复用连接
  keepAliveTimeout: 61_000,
  headersTimeout: 65_000,
});
// 须在 listen 之前 attach；只在本 HTTP 入口调用一次
ws.attach(app, server);
server.listen(configs.http_port, () => {
  console.log(\`HTTP server is listening, visit http://localhost:\${configs.http_port}\`);
  console.log(\`WebSocket endpoint: ws://localhost:\${configs.http_port}/ws\`);
});`
    : `app
  .http({
    // 对应 nginx upstream.keepalive_timeout=60s
    // 注意 nginx upstream.keepalive=N 必须主动配置，否则无法复用连接
    keepAliveTimeout: 61_000,
    headersTimeout: 65_000,
  })
  .listen(configs.http_port, () => {
    console.log(\`HTTP server is listening, visit http://localhost:\${configs.http_port}\`);
  });`;

  const startListen = useClusterListen
    ? `clusterListen({
  // 勿与 PM2 -i / 容器多副本叠用；容器 / K8s 优先单进程 + 副本扩缩
  workers: 'max',
  listen: () => {
    ${httpChain.replace(/\n/g, '\n    ')}
  },
});`
    : httpChain;

  imports.unshift(`import { configs } from '@/configs';`);

  // 默认注释掉：需要时解开本块，并取消上方 envelope 的 import 注释
  const envelopeBlock = `  // 如果要把所有请求都封装成固定格式并调整状态码为200，请解开下面的注释
  // envelope: {
  //   content: {
  //     success: envelope.success,
  //     statusCode: envelope.statusCode,
  //     data: envelope.payload,
  //   },
  // },
`;

  return `${imports.join('\n')}
import { logger } from '@/services/logger.service';

process.on('uncaughtException', (err) => {
  logger.fatal(err);
});

export const app = new WebApp({
  logger,
  // 按 Accept-Language 自动切换语言时，改用：
  // language: { mode: 'dynamic', header: 'accept-language', fallback: '${opts.language}' },
  language: { mode: 'fixed', language: '${opts.language}' },
  proxyIP: { mode: 'detect' },
${envelopeBlock}  mount: [
${mounts.join('\n')}
    routers('./src/routers'),
  ],
});

${startListen}

declare module '@aomex/web' {
  namespace WebApp {
    type T = WebApp.Infer<typeof app>;
    interface Props extends T {}
  }
}
`;
};

export const generateCli = (opts: {
  consoleMiddlewares: ConsoleMiddleware[];
  language: DefaultLanguage;
  cronPort: number;
}): string => {
  const hasCron = opts.consoleMiddlewares.includes('cron');
  const hasOpenapi = opts.consoleMiddlewares.includes('openapi');

  const imports = [`import { commanders, ConsoleApp } from '@aomex/console';`];

  if (hasCron) {
    imports.push(`import { crons } from '@aomex/cron';`);
    imports.push(`import { cache } from '@/services/cache.service';`);
  }
  if (hasOpenapi) {
    imports.push(`import { openapi } from '@aomex/openapi-generator';`);
    imports.push(`import { app as webApp } from '@/web';`);
  }

  const mounts: string[] = [];
  if (hasCron) {
    mounts.push(`    crons({
      commanders: './src/commanders',
      // 随机高位端口，降低与本机服务冲突、被扫到的概率
      port: ${opts.cronPort},
      store: cache,
    }),`);
  }
  if (hasOpenapi) {
    mounts.push(
      `    openapi({ routers: './src/routers', app: webApp, docs: { openapi: '3.2.1' } }),`,
    );
  }
  mounts.push(`    commanders('./src/commanders'),`);

  return `${imports.join('\n')}
import { logger } from '@/services/logger.service';

process.on('uncaughtException', (err) => {
  logger.fatal(err);
});

const app = new ConsoleApp({
  logger,
  language: '${opts.language}',
  mount: [
${mounts.join('\n')}
  ],
});

const code = await app.run();
// ... 如果有其他业务，请在 app.exit() 之前执行
await app.exit(code);

declare module '@aomex/console' {
  namespace ConsoleApp {
    type T = ConsoleApp.Infer<typeof app>;
    interface Props extends T {}
  }
}
`;
};

export const generateServicesIndex = (
  orm: Orm,
  opts?: { oauth2Presets?: OAuth2Preset[] },
): string => {
  const loaders = [`    passport: () => import('./passport.service.js'),`];
  if (orm !== 'none') {
    loaders.push(`    article: () => import('./article.service.js'),`);
  }
  for (const meta of oauth2PresetMetas(opts?.oauth2Presets ?? [])) {
    loaders.push(
      `    ${meta.serviceKey}: () => import('./${meta.serviceFile.replace(/\.ts$/, '.js')}'),`,
    );
  }

  // mongoose 无 Service 类进 combineServices；侧效导入保证启动即 registerLifecycle
  const mongooseImport =
    orm === 'mongoose' ? `\nimport './mongoose.service.js';` : '';

  return `import { combineServices } from '@aomex/common';${mongooseImport}

export const services = await combineServices({
${loaders.join('\n')}
});
`;
};

export const generateArticleService = (
  orm: Orm,
  prismaDatabase?: PrismaDatabase,
): string => {
  if (orm === 'prisma') {
    // mongodb 主键是 String，其余为 Int
    const idType = prismaDatabase === 'mongodb' ? 'string' : 'number';

    return `import { Service } from '@aomex/common';
import { prisma } from '@/services/prisma.service';
import type { Prisma } from '@/generated/prisma/client';
import { remember } from './cache.service';

export default class ArticleService extends Service {
  async findArticles() {
    return await prisma.article.findMany({
      orderBy: { id: 'desc' },
    });
  }

  @remember(2_000)
  async findArticleById(id: ${idType}) {
    return await prisma.article.findUnique({
      where: {
        id,
      },
    });
  }

  async createArticle(data: Prisma.articleCreateInput) {
    return prisma.article.create({
      data,
    });
  }

  async updateArticle(id: ${idType}, data: Prisma.articleUpdateInput) {
    return await prisma.article.update({
      where: { id },
      data,
    });
  }

  async deleteArticle(id: ${idType}) {
    return await prisma.article.delete({
      where: { id },
    });
  }
}
`;
  }

  if (orm === 'mongoose') {
    return `import { Service } from '@aomex/common';
import { ArticleModel } from '@/models/article.model';
import { remember } from './cache.service';

type ArticleInput = {
  title: string;
  content: string;
  summary?: string | null;
  published?: boolean;
  tags?: string[] | null;
};

type ArticlePatch = {
  title?: string;
  content?: string;
  summary?: string | null;
  published?: boolean;
  tags?: string[] | null;
};

const toArticle = (doc: {
  _id: { toString(): string };
  title: string;
  content: string;
  summary?: string | null;
  published: boolean;
  tags?: string[] | null;
}) => ({
  _id: String(doc._id),
  title: doc.title,
  content: doc.content,
  summary: doc.summary ?? null,
  published: doc.published,
  tags: doc.tags ?? null,
});

export default class ArticleService extends Service {
  async findArticles() {
    const docs = await ArticleModel.find().sort({ created_at: -1 }).lean();
    return docs.map(toArticle);
  }

  @remember(2_000)
  async findArticleById(id: string | number) {
    const doc = await ArticleModel.findById(String(id)).lean();
    return doc ? toArticle(doc) : null;
  }

  async createArticle(data: ArticleInput) {
    const doc = await ArticleModel.create(data);
    return toArticle(doc.toObject());
  }

  async updateArticle(id: string | number, data: ArticlePatch) {
    const doc = await ArticleModel.findByIdAndUpdate(String(id), data, {
      new: true,
    }).lean();
    return doc ? toArticle(doc) : null;
  }

  async deleteArticle(id: string | number) {
    return await ArticleModel.findByIdAndDelete(String(id)).lean();
  }
}
`;
  }

  throw new Error(
    `article service is only available when orm is prisma or mongoose, got: ${orm}`,
  );
};

const articleOpenapiBlocks = (language: DefaultLanguage, idExample: string) => {
  const t = scaffoldText(language);
  const idDocs = `.docs({ description: '${t.articleIdDesc}', example: ${idExample} })`;
  return {
    routerDocs: `  docs: {
    tags: ['${t.articleTag}'],
    deprecated: false,
  },`,
    idParam: (idRule: string) => `params({ id: ${idRule}${idDocs} })`,
    list: `  docs: {
    tags: ['${t.articleTag}'],
    summary: '${t.articleListSummary}',
    description: '${t.articleListDesc}',
    operationId: 'listArticles',
    deprecated: false,
    externalDocs: {
      description: '${t.articleExternalDocsDesc}',
      url: 'https://aomex.js.org',
    },
    showInOpenapi: true,
  },`,
    listResponse: `    response({
      statusCode: 200,
      description: '${t.articleListResponse}',
      content: rule.array(articleResponse),
    }),`,
    get: `  docs: {
    tags: ['${t.articleTag}'],
    summary: '${t.articleGetSummary}',
    description: '${t.articleGetDesc}',
    operationId: 'getArticle',
    deprecated: false,
    showInOpenapi: true,
  },`,
    getResponses: `    response({
      statusCode: 200,
      description: '${t.articleGetResponse}',
      content: articleResponse,
    }),
    response({
      statusCode: 404,
      description: '${t.articleNotFound}',
    }),`,
    create: `  docs: {
    tags: ['${t.articleTag}'],
    summary: '${t.articleCreateSummary}',
    description: '${t.articleCreateDesc}',
    operationId: 'createArticle',
    deprecated: false,
    showInOpenapi: true,
  },`,
    createResponse: `    response({
      statusCode: 201,
      description: '${t.articleCreateResponse}',
      content: articleResponse,
    }),`,
    update: `  docs: {
    tags: ['${t.articleTag}'],
    summary: '${t.articleUpdateSummary}',
    description: '${t.articleUpdateDesc}',
    operationId: 'updateArticle',
    deprecated: false,
    showInOpenapi: true,
  },`,
    updateResponse: `    response({
      statusCode: 200,
      description: '${t.articleUpdateResponse}',
      content: articleResponse,
    }),`,
    remove: `  docs: {
    tags: ['${t.articleTag}'],
    summary: '${t.articleDeleteSummary}',
    description: '${t.articleDeleteDesc}',
    operationId: 'deleteArticle',
    deprecated: false,
    showInOpenapi: true,
  },`,
    removeResponse: `    response({
      statusCode: 204,
      description: '${t.articleDeleteResponse}',
    }),`,
  };
};

export const generateMongooseFiles = (
  language: DefaultLanguage = 'zh-CN',
  enrichOpenapi = false,
): {
  mongoose: string;
  articleModel: string;
  articleRouter: string;
} => {
  const { articleNotFound } = scaffoldText(language);
  const oa = enrichOpenapi
    ? articleOpenapiBlocks(language, `'507f1f77bcf86cd799439011'`)
    : null;
  const idParam = oa
    ? oa.idParam('rule.string()')
    : 'params({ id: rule.string() })';
  return {
    mongoose: `import { registerLifecycle } from '@aomex/common';
import mongoose from 'mongoose';
import { configs } from '@/configs';

/**
 * 管理 Mongoose 连接生命周期；业务代码仍可 \`import { mongoose } from '@/services/mongoose.service'\`。
 */
await registerLifecycle({
  onInit: async () => {
    const uri = configs.database;
    if (!uri) throw new Error('DATABASE_URL is required');
    await mongoose.connect(uri);
  },
  onDestroy: () => mongoose.disconnect(),
});

export { mongoose };
`,
    articleModel: `import { rule } from '@aomex/common';
import { defineMongooseModel } from '@aomex/mongoose';

export const ArticleModel = defineMongooseModel('article', {
  schemas: {
    title: rule.string(),
    content: rule.string(),
    summary: rule.string().optional().nullable(),
    published: rule.boolean().default(false),
    tags: rule.array(rule.string()).optional().nullable(),
  },
  timestamps: {
    createdAt: 'created_at',
    updatedAt: 'updated_at',
  },
  indexes: [{ fields: { title: 1 } }],
});
`,
    articleRouter: oa
      ? `import { rule } from '@aomex/common';
import { body, params, response, Router } from '@aomex/web';
import { services } from '@/services';

const articleResponse = rule.object({
  _id: rule.string(),
  title: rule.string(),
  content: rule.string(),
  summary: rule.string().nullable(),
  published: rule.boolean(),
  tags: rule.array(rule.string()).nullable(),
});

export const router = new Router({
  prefix: '/articles',
${oa.routerDocs}
});

router.get('/', {
${oa.list}
  mount: [
${oa.listResponse}
  ],
  action: async (ctx) => {
    const articles = await services.article.findArticles();
    ctx.send(articles);
  },
});

router.get('/:id', {
${oa.get}
  mount: [
    ${idParam},
${oa.getResponses}
  ],
  action: async (ctx) => {
    const article = await services.article.findArticleById(ctx.params.id);
    if (!article) return ctx.throw(404);
    ctx.send(article);
  },
});

router.post('/', {
${oa.create}
  mount: [
    body({
      title: rule.string(),
      content: rule.string(),
      summary: rule.string().optional().nullable(),
      published: rule.boolean().optional(),
      tags: rule.array(rule.string()).optional().nullable(),
    }),
${oa.createResponse}
  ],
  action: async (ctx) => {
    const article = await services.article.createArticle(ctx.body);
    ctx.send(201, article);
  },
});

router.patch('/:id', {
${oa.update}
  mount: [
    ${idParam},
    body({
      title: rule.string().optional(),
      content: rule.string().optional(),
      summary: rule.string().optional().nullable(),
      published: rule.boolean().optional(),
      tags: rule.array(rule.string()).optional().nullable(),
    }),
${oa.updateResponse}
    response({
      statusCode: 404,
      description: '${articleNotFound}',
    }),
  ],
  action: async (ctx) => {
    const article = await services.article.updateArticle(
      ctx.params.id,
      ctx.body,
    );
    if (!article) return ctx.throw(404);
    ctx.send(article);
  },
});

router.delete('/:id', {
${oa.remove}
  mount: [
    ${idParam},
${oa.removeResponse}
  ],
  action: async (ctx) => {
    await services.article.deleteArticle(ctx.params.id);
    ctx.send(204);
  },
});
`
      : `import { rule } from '@aomex/common';
import { body, params, response, Router } from '@aomex/web';
import { services } from '@/services';

const articleResponse = rule.object({
  _id: rule.string(),
  title: rule.string(),
  content: rule.string(),
  summary: rule.string().nullable(),
  published: rule.boolean(),
  tags: rule.array(rule.string()).nullable(),
});

export const router = new Router({
  prefix: '/articles',
});

router.get('/', {
  mount: [
    response({
      statusCode: 200,
      content: rule.array(articleResponse),
    }),
  ],
  action: async (ctx) => {
    const articles = await services.article.findArticles();
    ctx.send(articles);
  },
});

router.get('/:id', {
  mount: [
    params({ id: rule.string() }),
    response({
      statusCode: 200,
      content: articleResponse,
    }),
    response({
      statusCode: 404,
      description: '${articleNotFound}',
    }),
  ],
  action: async (ctx) => {
    const article = await services.article.findArticleById(ctx.params.id);
    if (!article) return ctx.throw(404);
    ctx.send(article);
  },
});

router.post('/', {
  mount: [
    body({
      title: rule.string(),
      content: rule.string(),
      summary: rule.string().optional().nullable(),
      published: rule.boolean().optional(),
      tags: rule.array(rule.string()).optional().nullable(),
    }),
    response({
      statusCode: 201,
      content: articleResponse,
    }),
  ],
  action: async (ctx) => {
    const article = await services.article.createArticle(ctx.body);
    ctx.send(201, article);
  },
});

router.patch('/:id', {
  mount: [
    params({ id: rule.string() }),
    body({
      title: rule.string().optional(),
      content: rule.string().optional(),
      summary: rule.string().optional().nullable(),
      published: rule.boolean().optional(),
      tags: rule.array(rule.string()).optional().nullable(),
    }),
    response({
      statusCode: 200,
      content: articleResponse,
    }),
    response({
      statusCode: 404,
      description: '${articleNotFound}',
    }),
  ],
  action: async (ctx) => {
    const article = await services.article.updateArticle(
      ctx.params.id,
      ctx.body,
    );
    if (!article) return ctx.throw(404);
    ctx.send(article);
  },
});

router.delete('/:id', {
  mount: [
    params({ id: rule.string() }),
    response({
      statusCode: 204,
    }),
  ],
  action: async (ctx) => {
    await services.article.deleteArticle(ctx.params.id);
    ctx.send(204);
  },
});
`,
  };
};

export const generatePrismaArticleRouter = (
  language: DefaultLanguage,
  prismaDatabase?: PrismaDatabase,
  enrichOpenapi = false,
): string => {
  const { articleNotFound } = scaffoldText(language);
  const idRule = prismaDatabase === 'mongodb' ? 'rule.string()' : 'rule.int()';
  // 可空 Json：接口 null 需在进 Service 前转 DbNull；Service 仍用 Prisma.*Input
  const jsonNeedsDbNull =
    prismaDatabase !== 'sqlserver' && prismaDatabase !== 'mongodb';
  const jsonUtilImport = jsonNeedsDbNull
    ? `import { nullToDbNull } from '@aomex/prisma';\n`
    : '';
  const createArg = jsonNeedsDbNull
    ? "nullToDbNull(ctx.body, ['tags'])"
    : 'ctx.body';
  const updateArg = jsonNeedsDbNull
    ? "nullToDbNull(ctx.body, ['tags'])"
    : 'ctx.body';

  if (!enrichOpenapi) {
    return `import { rule } from '@aomex/common';
import { body, params, response, Router } from '@aomex/web';
import { services } from '@/services';
import {
  articleCreateBody,
  articleResponse,
  articleUpdateBody,
} from '@/schemas/article.schema';
${jsonUtilImport}
export const router = new Router({
  prefix: '/articles',
});

router.get('/', {
  mount: [
    response({
      statusCode: 200,
      content: rule.array(articleResponse),
    }),
  ],
  action: async (ctx) => {
    const articles = await services.article.findArticles();
    ctx.send(articles);
  },
});

router.get('/:id', {
  mount: [
    params({ id: ${idRule} }),
    response({
      statusCode: 200,
      content: articleResponse,
    }),
    response({
      statusCode: 404,
      description: '${articleNotFound}',
    }),
  ],
  action: async (ctx) => {
    const article = await services.article.findArticleById(ctx.params.id);
    if (!article) return ctx.throw(404);
    ctx.send(article);
  },
});

router.post('/', {
  mount: [
    body(articleCreateBody),
    response({
      statusCode: 201,
      content: articleResponse,
    }),
  ],
  action: async (ctx) => {
    const article = await services.article.createArticle(${createArg});
    ctx.send(201, article);
  },
});

router.patch('/:id', {
  mount: [
    params({ id: ${idRule} }),
    body(articleUpdateBody),
    response({
      statusCode: 200,
      content: articleResponse,
    }),
  ],
  action: async (ctx) => {
    const article = await services.article.updateArticle(ctx.params.id, ${updateArg});
    ctx.send(article);
  },
});

router.delete('/:id', {
  mount: [
    params({ id: ${idRule} }),
    response({
      statusCode: 204,
    }),
  ],
  action: async (ctx) => {
    await services.article.deleteArticle(ctx.params.id);
    ctx.send(204);
  },
});
`;
  }

  const idExample =
    prismaDatabase === 'mongodb' ? `'507f1f77bcf86cd799439011'` : '1';
  const oa = articleOpenapiBlocks(language, idExample);
  const idParam = oa.idParam(idRule);

  return `import { rule } from '@aomex/common';
import { body, params, response, Router } from '@aomex/web';
import { services } from '@/services';
import {
  articleCreateBody,
  articleResponse,
  articleUpdateBody,
} from '@/schemas/article.schema';
${jsonUtilImport}
export const router = new Router({
  prefix: '/articles',
${oa.routerDocs}
});

router.get('/', {
${oa.list}
  mount: [
${oa.listResponse}
  ],
  action: async (ctx) => {
    const articles = await services.article.findArticles();
    ctx.send(articles);
  },
});

router.get('/:id', {
${oa.get}
  mount: [
    ${idParam},
${oa.getResponses}
  ],
  action: async (ctx) => {
    const article = await services.article.findArticleById(ctx.params.id);
    if (!article) return ctx.throw(404);
    ctx.send(article);
  },
});

router.post('/', {
${oa.create}
  mount: [
    body(articleCreateBody),
${oa.createResponse}
  ],
  action: async (ctx) => {
    const article = await services.article.createArticle(${createArg});
    ctx.send(201, article);
  },
});

router.patch('/:id', {
${oa.update}
  mount: [
    ${idParam},
    body(articleUpdateBody),
${oa.updateResponse}
  ],
  action: async (ctx) => {
    const article = await services.article.updateArticle(ctx.params.id, ${updateArg});
    ctx.send(article);
  },
});

router.delete('/:id', {
${oa.remove}
  mount: [
    ${idParam},
${oa.removeResponse}
  ],
  action: async (ctx) => {
    await services.article.deleteArticle(ctx.params.id);
    ctx.send(204);
  },
});
`;
};

export const generateArticleSchema = (): string => {
  return `import { prismaInput, prismaOutput } from '@/generated/aomex/prisma';
import { rule, Validator } from '@aomex/common';

const tags = rule.array(rule.string());
const input = prismaInput.article
  .extend('tags', () => tags.nullable())
  .extend('title', (v) => v.trim().length({ min: 5, max: 50 }))
  .extend('summary', (v) => v.trim().length({ max: 200 }));
const output = prismaOutput.article.extend('tags', () => tags.nullable());

export const articleResponse = output;

export const articleCreateBody = input.pick('title', 'content', 'summary', 'published', 'tags');

export const articleUpdateBody = articleCreateBody.partial();

declare global {
  namespace PrismaJson {
    type ArticleTags = Validator.Infer<typeof tags>;
  }
}
`;
};

export const generateSlowTrace = (
  language: DefaultLanguage,
  opts?: { websocket?: boolean },
): string => {
  const text = scaffoldText(language);
  const withWebsocket = opts?.websocket === true;
  const imports = [
    `import { asyncTrace, traceMiddleware } from '@aomex/async-trace';`,
    `import type { WebContext } from '@aomex/web';`,
  ];
  if (withWebsocket) {
    imports.push(`import type { WebsocketContext } from '@aomex/websocket';`);
  }
  imports.push(`import { logger } from '@/services/logger.service';`);

  let content = `${imports.join('\n')}

export const httpSlowTrace = traceMiddleware('${text.slowTrace}', async (record, ctx: WebContext) => {
  if (record.duration > 1_000) {
    const { request } = ctx;
    const stack = asyncTrace.toStack([record]);
    logger.warn(\`\${request.method} \${request.pathname}\${request.search}\\n\\n\${stack}\`);
  }
});
`;

  if (withWebsocket) {
    content += `
export const socketSlowTrace = traceMiddleware('${text.socketSlowTrace}', async (record, ctx: WebsocketContext) => {
  if (record.duration > 1_000) {
    const stack = asyncTrace.toStack([record]);
    logger.warn(\`\${ctx.event}\\n\\n\${stack}\`);
  }
});
`;
  }

  return content;
};

/** 组合根共享 Caching + remember；业务键写在各自 Service */
export const generateCache = (): string => {
  return `import { Caching, createRemember } from '@aomex/cache';
import { CacheRedisAdapter } from '@aomex/cache-redis-adapter';
import { configs } from '@/configs';

const adapter = new CacheRedisAdapter(configs.redis);

export const cache = new Caching(adapter);

/**
 * 方法装饰器：缓存异步方法返回值（绑定本 cache；未命中时并发只跑一次）。
 *
 * \`\`\`ts
 * import { Service } from '@aomex/common';
 * import { remember } from '@/services/cache.service';
 *
 * export default class ArticleService extends Service {
 *   // 简写：过期时间（毫秒或 '1 minute'）；key 默认按「类名-方法名-参数」生成
 *   \\@remember(60_000)
 *   async findById(id: number) {
 *     return db.article.findUnique({ where: { id } });
 *   }
 *
 *   // 完整写法：自定义 key / defaultValue
 *   \\@remember({
 *     duration: '1 minute',
 *     key: (id) => \`article:\${id}\`,
 *     // defaultValue: null,
 *   })
 *   async findByIdCached(id: number) {
 *     return db.article.findUnique({ where: { id } });
 *   }
 * }
 * \`\`\`
 */
export const remember = createRemember(cache);
`;
};

/** Bearer 会话等鉴权相关缓存：示范「业务缓存放领域 Service」 */
export const generatePassportService = (): string => {
  return `import { Service } from '@aomex/common';
import { cache } from '@/services/cache.service';

/** Bearer 策略会话：token → userId（见 auth.md.ts） */
export default class PassportService extends Service {
  private readonly userToken = cache.key('passport-user-token', 'v1');

  async getUserIdByToken(token: string, refreshTTL: boolean) {
    const key = this.userToken.keyHash(token);
    const userId = await cache.get<number>(key);
    if (!userId) return null;
    if (refreshTTL) {
      await cache.expire(key, '1 day');
    }
    return userId;
  }

  async setUserIdInToken(token: string, userId: number) {
    const key = this.userToken.keyHash(token);
    await cache.set(key, userId, '1 day');
  }

  async deleteUserToken(token: string) {
    const key = this.userToken.keyHash(token);
    await cache.delete(key);
  }
}
`;
};

/** 本地 / Prisma CLI 共用；容器无 .env 时 ENOENT 忽略（密钥走 compose env_file） */
export const generateLoadEnvScript =
  (): string => `import { loadEnvFile } from 'node:process';

try {
  loadEnvFile('.env');
} catch (err) {
  if (err?.code !== 'ENOENT') throw err;
}
`;

export const generateStartScript = (opts: {
  orm: Orm;
  hasCron: boolean;
  hasWeb: boolean;
  packageManager: PackageManager;
}): string => {
  const exec = packageManagerExec(opts.packageManager);

  const prismaBlock =
    opts.orm === 'prisma'
      ? `
if (existsSync('prisma/migrations')) {
  execSync('${exec} prisma migrate deploy', { stdio: 'inherit' });
} else if (existsSync('prisma/schema.prisma')) {
  execSync('${exec} prisma db push', { stdio: 'inherit' });
}
`
      : '';

  const webSpawn = opts.hasWeb
    ? `// node --watch 会监听到 volumes，原因未知，换成 tsx
const web = spawn(
  'node',
  [
    ...devOnlyArgs,
    fileURLToPath(import.meta.resolve('tsx/cli')),
    'watch',
    '--include=src',
    '--include=.env',
    'src/web.ts',
  ],
  spawnOpts,
);
`
    : '';

  const cronSpawn = opts.hasCron
    ? `// 等同 \`${exec} aomex cron:start\`，额外挂上本地开发旗标
const cron = spawn(
  'node',
  [...devOnlyArgs, './node_modules/@aomex/console/bin.mjs', 'cron:start'],
  spawnOpts,
);
`
    : '';

  const childrenList = [
    ...(opts.hasWeb ? ['web'] : []),
    ...(opts.hasCron ? ['cron'] : []),
  ].join(', ');

  const shutdownSignals = [
    ...(opts.hasWeb ? [`  web.kill('SIGINT');`] : []),
    ...(opts.hasCron
      ? [
          `  // 比直接 SIGINT cron 更好：等任务把 isAlive() 收完再退出`,
          `  try {`,
          `    execSync('${exec} aomex cron:stop', { stdio: 'inherit' });`,
          `  } catch {`,
          `    // 双 Ctrl+C / cron 已退出等：继续后面的等待与强杀`,
          `  }`,
        ]
      : []),
  ].join('\n');

  const urlImport = opts.hasWeb
    ? `\nimport { fileURLToPath } from 'node:url';`
    : '';

  return `import { execSync, spawn } from 'node:child_process';
import { copyFileSync, existsSync } from 'node:fs';
import process from 'node:process';${urlImport}
import { sleep } from '@aomex/common';

if (!existsSync('.env')) {
  copyFileSync('.env.example', '.env');
}

execSync('docker compose -f docker-compose.yml up --wait', { stdio: 'inherit' });
const healthCheck = execSync('docker compose -f docker-compose.yml ps', { encoding: 'utf8' });
if (healthCheck.includes('unhealthy')) process.exit(1);
${prismaBlock}
const gracefulShutdownMs = 10_000;
const spawnOpts = {
  // 避免终端 SIGINT 同时打到子进程
  detached: true,
  stdio: ['ignore', 'inherit', 'inherit'],
  env: {
    ...process.env,
    // WHY_RUNNING_DELAY 须小于强杀超时
    WHY_RUNNING_DELAY: String(gracefulShutdownMs - 2_000),
  },
};
// 本地开发用 CLI 旗标（可与 node.config.json 的 import 合并）；勿塞 NODE_OPTIONS，否则会整份顶掉 config 的 nodeOptions
const devOnlyArgs = [
  '--config-file=node.config.json',
  '--trace-warnings',
  '--import',
  '@aomex-contrib/why-running/register',
];
${webSpawn}${cronSpawn}const children = [${childrenList}];

const alive = (child) => child.exitCode == null && child.signalCode == null;
const waitExit = (child) =>
  new Promise((resolve) => (alive(child) ? child.once('exit', resolve) : resolve()));
// 强杀整组以清 tsx watch worker；优雅退出用 child.kill(SIGINT) / cron:stop
const killGroup = (child, signal) => {
  if (child.pid == null) return;
  if (process.platform !== 'win32') {
    try {
      process.kill(-child.pid, signal);
      return;
    } catch {}
  }
  child.kill(signal);
};

process.on('SIGINT', async () => {
  console.error('\\nShutting down...\\n');
${shutdownSignals}
  const waitExits = Promise.all(children.map(waitExit));
  const timedOut = await Promise.race([
    waitExits.then(() => false),
    sleep(gracefulShutdownMs).then(() => true),
  ]);
  if (timedOut) {
    for (const child of children) {
      if (alive(child)) killGroup(child, 'SIGKILL');
    }
    await waitExits;
  }
  execSync('docker compose -f docker-compose.yml down', { stdio: 'inherit' });
  process.exit(0);
});
`;
};

export const generateCookieKey = (): string => {
  return `export enum CookieKey {
  ACCESS_TOKEN = 'access_token',
  /** AuthSessionStrategy Cookie 名 */
  SESSION_ID = 'sessionId',
}
`;
};

export const generateGlobalErrorRewrite =
  (): string => `import { formatError } from '@aomex/web';
import { rule } from '@aomex/common';

export const globalErrorRewrite = formatError({
  content: {
    code: rule.string(),
    message: rule.string(),
  },
  handler(err) {
    return {
      code: err.code || '',
      message: err.message,
    };
  },
});
`;

export const generateAccessLog = (
  transports: LoggerTransport[],
  opts?: { websocket?: boolean },
): string => {
  const withWebsocket = opts?.websocket === true;
  const loggerImports = new Set<string>();
  const httpList: string[] = [];
  const wsList: string[] = [];

  const useConsole =
    transports.includes('console') || !transports.includes('file');
  if (useConsole) {
    loggerImports.add('ConsoleTransport');
    httpList.push(`    new ConsoleTransport(),`);
    if (withWebsocket) wsList.push(`    new ConsoleTransport(),`);
  }
  if (transports.includes('file')) {
    loggerImports.add('FileTransport');
    httpList.push(
      `    new FileTransport({ file: 'logs/http/{year}-{month}-{day}/{level}.log' }),`,
    );
    if (withWebsocket) {
      wsList.push(
        `    new FileTransport({ file: 'logs/ws/{year}-{month}-{day}/{level}.log' }),`,
      );
    }
  }
  if (!httpList.length) {
    loggerImports.add('ConsoleTransport');
    httpList.push(`    new ConsoleTransport(),`);
    if (withWebsocket) wsList.push(`    new ConsoleTransport(),`);
  }

  const lines = [
    `import { httpAccessLog as createHttpAccessLog } from '@aomex/access-log';`,
  ];
  if (withWebsocket) {
    lines.push(
      `import { websocketAccessLog as createWebsocketAccessLog } from '@aomex/access-log/websocket';`,
    );
  }
  lines.push(
    `import { ${[...loggerImports].join(', ')} } from '@aomex/logger';`,
    '',
    `export const httpAccessLog = createHttpAccessLog({`,
    `  transports: [`,
    ...httpList,
    `  ],`,
    `});`,
  );
  if (withWebsocket) {
    lines.push(
      '',
      `export const wsAccessLog = createWebsocketAccessLog({`,
      `  transports: [`,
      ...wsList,
      `  ],`,
      `});`,
    );
  }
  return `${lines.join('\n')}\n`;
};

export const generateDeployCompose = (opts: {
  env: 'production' | 'integration';
  hasCron: boolean;
  orm: Orm;
  cluster: ClusterStrategy;
  packageManager: PackageManager;
}): string => {
  const image = `{{projectName}}:${opts.env}`;
  const envFile = `.env.${opts.env}`;
  const exec = packageManagerExec(opts.packageManager);
  const migrationDepends =
    opts.orm === 'prisma'
      ? `    depends_on:
      migration:
        condition: service_completed_successfully
`
      : '';
  const migration =
    opts.orm === 'prisma'
      ? `  migration:
    image: ${image}
    env_file:
      - ${envFile}
    command: ${exec} prisma migrate deploy
    restart: "no"
`
      : '';
  const cron = opts.hasCron
    ? `  cron:
    image: ${image}
    env_file:
      - ${envFile}
${migrationDepends}    volumes:
      - ./volumes/logs-cron:/codes/logs
    # tini 作 PID 1：转发停机信号、回收任务子进程僵尸
    init: true
    restart: unless-stopped
    command: ${exec} aomex cron:start
`
    : '';

  const clusterHint =
    opts.cluster === 'cluster-listen'
      ? `    # 已用内置 clusterListen 吃满多核；勿再 --scale api / PM2 -i
`
      : opts.cluster === 'pm2'
        ? `    # 已用 pm2-runtime cluster；勿再 --scale api / clusterListen
`
        : '';

  return `services:
${migration}  api:
    image: ${image}
    env_file:
      - ${envFile}
${migrationDepends}    volumes:
      - ./volumes/logs-api:/codes/logs
    restart: unless-stopped
    ulimits:
      nofile:
        soft: 65535
        hard: 65535
${clusterHint}    ports:
      - 3000:3000
${cron}`;
};

/** 供容器 CMD pm2-runtime 使用（ESM；PM2 读 named export apps）；密钥多由 compose env_file 注入 */
export const generatePm2Ecosystem = (): string => `export const apps = [
  {
    name: 'api',
    script: 'src/web.js',
    instances: 'max',
    exec_mode: 'cluster',
    // 由 Dockerfile CMD pm2-runtime 加载；勿与 clusterListen / 容器多副本叠用
    node_args: '--config-file=node.config.json',
  },
];
`;

export type DockerComposeImages = {
  mysql: string;
  redis: string;
  postgres: string;
  mongo: string;
};

export const generateDockerCompose = (
  projectName: string,
  orm: Orm,
  db: PrismaDatabase | undefined,
  images: DockerComposeImages,
): string => {
  const services: string[] = [];

  const needMysql = (orm === 'prisma' && db === 'mysql') || false;
  const needPostgres =
    orm === 'prisma' && (db === 'postgresql' || db === 'cockroachdb');
  const needMongo =
    orm === 'mongoose' || (orm === 'prisma' && db === 'mongodb');

  if (needMysql) {
    services.push(`  mysql:
    image: mysql:${images.mysql}
    environment:
      # 与 DATABASE_URL 保持一致；首次初始化 data 目录时自动建库（改库名 / 升镜像需清 volumes/mysql）
      MYSQL_ROOT_PASSWORD: abcde
      MYSQL_DATABASE: ${projectName}
    volumes:
      - ./volumes/mysql:/var/lib/mysql
    ports:
      - 3306:3306
    # 字符集/排序规则默认：utf8mb4 + utf8mb4_0900_ai_ci
    command:
      - --max_connections=4096
      # binlog 保留 2 天（172800 秒）
      - --binlog_expire_logs_seconds=172800
      # 开启慢查询日志（默认写在数据目录：./volumes/mysql/<hostname>-slow.log）
      - --slow_query_log=1
      # 执行超过 2 秒记入慢查询
      - --long_query_time=2
    healthcheck:
      test:
        [
          "CMD",
          "mysqladmin",
          "ping",
          "-h",
          "localhost",
          "-u",
          "root",
          "-p$$MYSQL_ROOT_PASSWORD",
        ]
      # interval 短：再次 up --wait 几乎立刻过；首次初始化靠 start_period + retries
      interval: 1s
      timeout: 3s
      retries: 30
      start_period: 20s`);
  }

  if (needPostgres && db === 'postgresql') {
    services.push(`  postgres:
    image: postgres:${images.postgres}
    environment:
      # 与 DATABASE_URL 保持一致；首次初始化 data 目录时自动建库（改库名 / 升镜像需清 volumes/postgres）
      POSTGRES_PASSWORD: abcde
      POSTGRES_DB: ${projectName}
    volumes:
      - ./volumes/postgres:/var/lib/postgresql/data
    ports:
      - 5432:5432`);
  }

  if (needPostgres && db === 'cockroachdb') {
    services.push(`  cockroach:
    image: cockroachdb/cockroach:latest
    command: start-single-node --insecure
    volumes:
      - ./volumes/cockroach:/cockroach/cockroach-data
    ports:
      - 26257:26257
      - 8080:8080`);
  }

  if (needMongo) {
    services.push(`  mongo:
    image: mongo:${images.mongo}
    environment:
      MONGO_INITDB_ROOT_USERNAME: root
      MONGO_INITDB_ROOT_PASSWORD: abcde
    volumes:
      - ./volumes/mongo:/data/db
    ports:
      - 27017:27017`);
  }

  services.push(`  redis:
    image: redis:${images.redis}
    env_file:
      - .env
    volumes:
      - ./volumes/redis:/data
    ports:
      - 6379:6379
    command:
      - --requirepass
      - \${REDIS_PASSWORD}
      # 内存上限；未设置时淘汰策略不会生效
      - --maxmemory
      - 2gb
      # 所有 key 按 LRU 淘汰（适合缓存）
      - --maxmemory-policy
      - allkeys-lru`);

  return `services:
${services.join('\n')}
`;
};

export const generateEnvExample = (
  projectName: string,
  opts: ScaffoldOptions,
  /** local：本地开发默认密码；deploy：integration/production 用占位符 */
  mode: 'local' | 'deploy' = 'local',
): string => {
  const password = mode === 'local' ? 'abcde' : 'CHANGE_ME';
  const lines: string[] = [];

  if (opts.orm === 'prisma' && opts.prismaDatabase) {
    lines.push(
      `DATABASE_URL=${databaseUrl(opts.prismaDatabase, projectName, password)}`,
    );
  } else if (opts.orm === 'mongoose') {
    lines.push(
      `DATABASE_URL=mongodb://root:${password}@localhost:27017/${projectName}?authSource=admin`,
    );
  }

  // 本地开发用 .env 带 TZ；integration/production 由 Dockerfile ENV TZ 提供
  if (mode === 'local') {
    lines.push(
      '# 本地开发时配置在.env，部署时配置在Dockerfile',
      `TZ=${opts.timezone}`,
    );
  }

  lines.push(
    `REDIS_HOST=${mode === 'local' ? 'localhost' : ''}`,
    `REDIS_PASSWORD=${password}`,
  );

  if (
    opts.auth.includes('oauth2') &&
    (opts.oauth2Client || opts.oauth2Presets.length > 0)
  ) {
    const metas = oauth2PresetMetas(opts.oauth2Presets);
    if (metas.length > 0) {
      const placeholder = mode === 'local' ? 'change-me' : 'CHANGE_ME';
      lines.push('');
      lines.push('# OAuth2 / OIDC / 微信（厂商后台回调须与路由一致）');
      const seen = new Set<string>();
      for (const meta of metas) {
        for (const key of meta.envKeys) {
          if (seen.has(key)) continue;
          seen.add(key);
          lines.push(`${key}=${placeholder}`);
        }
      }
    }
  }

  if (loggerNeedsSecrets(opts.loggerTransports)) {
    lines.push('');
    lines.push('# Logger 出口密钥（空则对应 transport disabled）');
    if (opts.loggerTransports.includes('webhook')) {
      lines.push('LOG_WEBHOOK_URL=');
    }
    if (opts.loggerTransports.includes('sentry')) {
      lines.push('SENTRY_DSN=');
    }
    if (opts.loggerTransports.includes('telegram')) {
      lines.push('TELEGRAM_BOT_TOKEN=');
      lines.push('TELEGRAM_CHAT_ID=');
    }
  }

  return lines.join('\n') + '\n';
};

/** `name` / `name@version` / `@scope/name@version` → [name, version]；无版本默认 `*` */
export const parseDependencySpec = (spec: string): [string, string] => {
  if (spec.startsWith('@')) {
    const at = spec.indexOf('@', 1);
    if (at === -1) return [spec, '*'];
    return [spec.slice(0, at), spec.slice(at + 1)];
  }
  const at = spec.indexOf('@');
  if (at === -1) return [spec, '*'];
  return [spec.slice(0, at), spec.slice(at + 1)];
};

export const dependencyRecord = (specs: string[]): Record<string, string> => {
  const out: Record<string, string> = {};
  for (const spec of specs) {
    const [name, version] = parseDependencySpec(spec);
    out[name] = version;
  }
  return Object.fromEntries(
    Object.entries(out).sort(([a], [b]) => a.localeCompare(b)),
  );
};

export const generatePackageJson = (opts: {
  packageManager: PackageManager;
  packageManagerVersion: string;
  hasCron: boolean;
  scaffoldOptions: ScaffoldOptions;
  /** @aomex/* 统一版本（由 resolveAomexVersion 解析） */
  aomexVersion: string;
  /** @aomex-contrib/* 各包版本（至少含 why-running） */
  aomexContribVersions?: Record<string, string>;
  /** prisma / @prisma/* 统一版本（由 resolvePrismaVersion 解析，仅 7.x）；非 prisma 可省略 */
  prismaVersion?: string;
}): Record<string, any> => {
  const scripts: Record<string, string> = {
    start: 'node scripts/start.mjs',
  };
  if (opts.scaffoldOptions.platforms.includes('console')) {
    scripts['aomex'] =
      'node --config-file=node.config.json ./node_modules/@aomex/console/bin.mjs';
  }
  scripts['prepare'] = 'husky || true';
  scripts['deploy:production'] = 'node scripts/deploy.mjs production';
  scripts['deploy:integration'] = 'node scripts/deploy.mjs integration';
  scripts['deploy:api'] = 'node scripts/deploy-api.mjs production';
  if (opts.hasCron) {
    scripts['deploy:cron'] = 'node scripts/deploy-cron.mjs production';
    scripts['cron:stats'] = 'node scripts/docker-cron-stats.mjs';
    scripts['cron:stop'] = 'node scripts/docker-cron-stop.mjs';
  }

  const groups = buildDependencyGroups(
    opts.scaffoldOptions,
    opts.aomexVersion,
    opts.prismaVersion,
    opts.aomexContribVersions,
  );
  const dependencies = dependencyRecord(groups.find((g) => !g.dev)?.pkgs ?? []);
  const devDependencies = dependencyRecord(
    groups.find((g) => g.dev)?.pkgs ?? [],
  );

  // packageManager / devEngines 紧跟 scripts（devEngines 仅 pnpm 支持）
  let packageManager: string | undefined;
  let devEngines: Record<string, unknown> | undefined;
  if (opts.packageManager === 'pnpm') {
    // 顶层 packageManager 交给 Corepack；devEngines.runtime 用于自动下载 Node
    packageManager = `pnpm@${opts.packageManagerVersion}`;
    devEngines = {
      runtime: {
        name: 'node',
        version: '{{nodeVersion}}',
        onFail: 'download',
      },
    };
  } else if (opts.packageManager === 'yarn') {
    packageManager = `yarn@${opts.packageManagerVersion}`;
  }

  const installScriptPolicy = buildAllowInstallScripts();
  // npm allowScripts / yarn dependenciesMeta 放末尾（pnpm 写在 pnpm-workspace.yaml；Yarn 无独立文件）
  const allowScripts =
    opts.packageManager === 'npm' ? installScriptPolicy : undefined;
  const dependenciesMeta =
    opts.packageManager === 'yarn'
      ? toYarnDependenciesMeta(installScriptPolicy)
      : undefined;

  return {
    name: '{{projectName}}',
    private: true,
    license: 'UNLICENSED',
    type: 'module',
    engines: {
      node: '{{nodeVersion}}',
    },
    scripts,
    ...(packageManager ? { packageManager } : {}),
    ...(devEngines ? { devEngines } : {}),
    dependencies,
    devDependencies,
    ...(allowScripts ? { allowScripts } : {}),
    ...(dependenciesMeta ? { dependenciesMeta } : {}),
  };
};

/** TypeScript 7 only：不再兼容 moduleResolution:node / downlevelIteration 等已移除选项。
 * `target` / `lib` 由写入时的 `{{esVersion}}` 按 Node 主版本替换（见 `esVersionForNodeMajor`）。
 */
export const generateTsconfig = (_opts: { orm: Orm }): string => {
  return (
    JSON.stringify(
      {
        compilerOptions: {
          target: '{{esVersion}}',
          lib: ['{{esVersion}}'],
          module: 'esnext',
          moduleResolution: 'bundler',
          strict: true,
          skipLibCheck: true,
          forceConsistentCasingInFileNames: true,
          verbatimModuleSyntax: true,
          resolveJsonModule: true,
          allowUnusedLabels: false,
          allowUnreachableCode: false,
          exactOptionalPropertyTypes: false,
          noFallthroughCasesInSwitch: true,
          noImplicitOverride: true,
          noImplicitReturns: true,
          noPropertyAccessFromIndexSignature: true,
          noUncheckedIndexedAccess: true,
          noUnusedLocals: true,
          noUnusedParameters: true,
          declaration: false,
          removeComments: true,
          sourceMap: true,
          rootDir: './',
          outDir: 'build',
          noEmit: false,
          paths: {
            '@/*': ['./src/*'],
          },
        },
      },
      null,
      2,
    ) + '\n'
  );
};

export const generateDockerfile = (
  env: 'production' | 'integration',
  cluster: ClusterStrategy = 'none',
  timezone = 'UTC',
): string => {
  const cmd =
    cluster === 'pm2'
      ? `# 容器内用 pm2-runtime 作 PID 1（单容器多进程）；勿在宿主机再 pm2 start
CMD ["./node_modules/.bin/pm2-runtime", "ecosystem.config.mjs"]`
      : `CMD ["node", "--config-file=node.config.json", "src/web.js"]`;

  return `FROM node:{{nodeVersion}}

ENV TZ=${timezone}
ENV PORT=3000
ENV NODE_ENV=${env}
ENV FORCE_COLOR=3

COPY . /codes
WORKDIR /codes

RUN sh scripts/build-in-docker.sh

${cmd}
`;
};

/** 部署 / cron 脚本共用：探测 docker 是否免 sudo，以及 stop&+exec+wait */
export const generateDockerCliScript =
  (): string => `import { spawn, spawnSync } from 'node:child_process';
import process from 'node:process';

/** @type {string[] | undefined} */
let cachedDockerCmd;

/** @returns {string[]} 如 ['docker'] 或 ['sudo', 'docker'] */
export const dockerCmd = () => {
  if (cachedDockerCmd) return cachedDockerCmd;
  if (spawnSync('docker', ['info'], { stdio: 'ignore' }).status === 0) {
    return (cachedDockerCmd = ['docker']);
  }
  if (spawnSync('sudo', ['-n', 'docker', 'info'], { stdio: 'ignore' }).status === 0) {
    return (cachedDockerCmd = ['sudo', 'docker']);
  }
  // 可能要输入密码：stdio inherit 才能提示
  if (spawnSync('sudo', ['docker', 'info'], { stdio: 'inherit' }).status === 0) {
    return (cachedDockerCmd = ['sudo', 'docker']);
  }
  console.error('docker unavailable (need docker permission or sudo)');
  process.exit(1);
};

/**
 * @param {string[]} args
 * @param {{ exitOnError?: boolean } & import('node:child_process').SpawnSyncOptions} [opts]
 */
export const runDocker = (args, opts = {}) => {
  const { exitOnError = true, ...spawnOpts } = opts;
  const cmd = dockerCmd();
  const result = spawnSync(cmd[0], [...cmd.slice(1), ...args], {
    stdio: 'inherit',
    ...spawnOpts,
  });
  const code = result.status ?? 1;
  if (exitOnError && code !== 0) process.exit(code);
  return code;
};

/** @param {string[]} args @param {import('node:child_process').SpawnOptions} [opts] */
export const spawnDocker = (args, opts = {}) => {
  const cmd = dockerCmd();
  return spawn(cmd[0], [...cmd.slice(1), ...args], { stdio: 'inherit', ...opts });
};

/** docker update 成功会打印容器 id；只藏 stdout，stderr 仍可见 */
const dockerUpdateStdio = { stdio: ['inherit', 'ignore', 'inherit'] };

/** 失败抛错（带 exitCode），便于 finally；勿在此 process.exit */
const runDockerOrThrow = (args, opts = {}) => {
  const code = runDocker(args, { exitOnError: false, ...opts });
  if (code !== 0) {
    const err = new Error(\`docker \${args.join(' ')} exited \${code}\`);
    err.exitCode = code;
    throw err;
  }
};

/** @param {string} composeFile @param {string} aomexExec */
export const stopCronWithProgress = async (composeFile, aomexExec) => {
  const cmd = dockerCmd();
  const ps = spawnSync(
    cmd[0],
    [...cmd.slice(1), 'compose', '--file', composeFile, 'ps', '-q', 'cron'],
    { encoding: 'utf8' },
  );
  const containerIds = (ps.stdout ?? '').trim().split(/\\s+/).filter(Boolean);
  // 无 running cron 时 exec 会失败，由调用方（如 cron:stop 脚本）自行处理空列表
  if (containerIds.length === 0) return;
  /** @type {unknown} */
  let failure;
  try {
    for (const id of containerIds) {
      runDockerOrThrow(['update', '--restart=no', id], dockerUpdateStdio);
    }
    runDockerOrThrow([
      'compose',
      '--file',
      composeFile,
      'exec',
      '-it',
      'cron',
      '/bin/sh',
      '-c',
      \`\${aomexExec} aomex cron:stop\`,
    ]);
    // cron:stop 返回 ≠ 槽已释放；等到进程走完 pong / 主流程再 stop
    const deadline = Date.now() + 120_000;
    while (Date.now() < deadline) {
      const still = spawnSync(
        cmd[0],
        [
          ...cmd.slice(1),
          'compose',
          '--file',
          composeFile,
          'ps',
          '--status',
          'running',
          '--services',
        ],
        { encoding: 'utf8' },
      );
      const running = (still.stdout ?? '')
        .split(/\\r?\\n/)
        .map((line) => line.trim())
        .includes('cron');
      if (!running) break;
      await new Promise((r) => setTimeout(r, 500));
    }
    runDockerOrThrow(['compose', '--file', composeFile, 'stop', 'cron']);
  } catch (err) {
    failure = err;
  } finally {
    // stop 不删容器；无论成败都写回 unless-stopped（process.exit 不会跑 finally，故上面只抛错）
    for (const id of containerIds) {
      const code = runDocker(['update', '--restart=unless-stopped', id], {
        exitOnError: false,
        ...dockerUpdateStdio,
      });
      if (code !== 0 && failure == null) {
        const err = new Error(\`docker update --restart=unless-stopped exited \${code}\`);
        err.exitCode = code;
        failure = err;
      }
    }
  }
  if (failure != null) {
    const code =
      typeof failure === 'object' &&
      failure !== null &&
      'exitCode' in failure &&
      typeof failure.exitCode === 'number'
        ? failure.exitCode
        : 1;
    process.exit(code);
  }
};

export const CRON_COMPOSE_CANDIDATES = [
  'docker-compose-production.yml',
  'docker-compose-integration.yml',
];

/** 探测哪份部署 compose 里 cron 在跑（勿用本地 docker-compose.yml）。
 * production / integration 默认共用目录名作 project，ps 会命中同一容器；按容器 id 去重，避免 stats/stop 跑两遍。
 */
export const resolveRunningCronComposeFiles = () => {
  const seen = new Set();
  return CRON_COMPOSE_CANDIDATES.filter((composeFile) => {
    const cmd = dockerCmd();
    const result = spawnSync(
      cmd[0],
      [
        ...cmd.slice(1),
        'compose',
        '--file',
        composeFile,
        'ps',
        '-q',
        'cron',
      ],
      { encoding: 'utf8' },
    );
    if (result.status !== 0) return false;
    const ids = (result.stdout ?? '').trim().split(/\\s+/).filter(Boolean);
    if (ids.length === 0) return false;
    const key = ids.slice().sort().join(',');
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
};

/** 探测正在跑的 cron compose；没有则打印一次并按调用方退出码结束 */
export const requireRunningCronComposeFiles = (emptyExitCode) => {
  const composeFiles = resolveRunningCronComposeFiles();
  if (composeFiles.length === 0) {
    console.error(
      'no running cron service (checked docker-compose-production.yml / docker-compose-integration.yml)',
    );
    process.exit(emptyExitCode);
  }
  return composeFiles;
};
`;

export const generateDockerDeployScript = (opts: {
  hasCron: boolean;
  packageManager: PackageManager;
}): string => {
  const exec = packageManagerExec(opts.packageManager);
  const stopCron = opts.hasCron
    ? `await stopCronWithProgress(composeFile, '${exec}');
`
    : '';
  const importStop = opts.hasCron ? ', stopCronWithProgress' : '';
  return `import { runDocker${importStop} } from './docker-cli.mjs';

const env = process.argv[2];
if (!env) {
  console.error('usage: node scripts/deploy.mjs <production|integration>');
  process.exit(1);
}

const projectName = '{{projectName}}';
const composeFile = \`docker-compose-\${env}.yml\`;

runDocker(['build', '--tag', \`\${projectName}:\${env}\`, '--file', \`Dockerfile.\${env}\`, '.']);
${stopCron}runDocker(['compose', '--file', composeFile, 'stop', 'api']);
runDocker(['compose', '--file', composeFile, 'up', '-d', '--remove-orphans']);
`;
};

export const generateDockerDeployApiScript =
  (): string => `import { runDocker } from './docker-cli.mjs';

const env = process.argv[2];
if (!env) {
  console.error('usage: node scripts/deploy-api.mjs <production|integration>');
  process.exit(1);
}

const projectName = '{{projectName}}';
const composeFile = \`docker-compose-\${env}.yml\`;

runDocker(['build', '--tag', \`\${projectName}:\${env}\`, '--file', \`Dockerfile.\${env}\`, '.']);
runDocker(['compose', '--file', composeFile, 'stop', 'api']);
runDocker(['compose', '--file', composeFile, 'up', 'api', '-d']);
`;

export const generateDockerDeployCronScript = (opts: {
  packageManager: PackageManager;
}): string => {
  const exec = packageManagerExec(opts.packageManager);
  return `import { runDocker, stopCronWithProgress } from './docker-cli.mjs';

const env = process.argv[2];
if (!env) {
  console.error('usage: node scripts/deploy-cron.mjs <production|integration>');
  process.exit(1);
}

const projectName = '{{projectName}}';
const composeFile = \`docker-compose-\${env}.yml\`;

runDocker(['build', '--tag', \`\${projectName}:\${env}\`, '--file', \`Dockerfile.\${env}\`, '.']);
await stopCronWithProgress(composeFile, '${exec}');
runDocker(['compose', '--file', composeFile, 'up', 'cron', '-d']);
`;
};

export const generateDockerCronStatsScript = (opts: {
  packageManager: PackageManager;
}): string => {
  const exec = packageManagerExec(opts.packageManager);
  return `import { requireRunningCronComposeFiles, runDocker } from './docker-cli.mjs';

const composeFiles = requireRunningCronComposeFiles(1);

// aomex cron:stats 常以 130（SIGINT）结束，忽略
for (const composeFile of composeFiles) {
  runDocker(
    [
      'compose',
      '--file',
      composeFile,
      'exec',
      '-it',
      'cron',
      '/bin/sh',
      '-c',
      '${exec} aomex cron:stats',
    ],
    { exitOnError: false },
  );
}
`;
};

export const generateDockerCronStopScript = (opts: {
  packageManager: PackageManager;
}): string => {
  const exec = packageManagerExec(opts.packageManager);
  return `import {
  requireRunningCronComposeFiles,
  stopCronWithProgress,
} from './docker-cli.mjs';

const composeFiles = requireRunningCronComposeFiles(0);

for (const composeFile of composeFiles) {
  await stopCronWithProgress(composeFile, '${exec}');
}
`;
};

export const generateBuildInDockerScript = (pm: PackageManager): string => {
  const exec = packageManagerExec(pm);
  const installDev =
    pm === 'pnpm'
      ? 'pnpm install --no-prod --frozen-lockfile --no-runtime'
      : pm === 'yarn'
        ? 'yarn install --frozen-lockfile'
        : 'npm ci';
  const installProd =
    pm === 'pnpm'
      ? `pnpm install --prod --no-runtime
pnpm store prune`
      : pm === 'yarn'
        ? 'yarn install --production --frozen-lockfile'
        : 'npm prune --omit=dev';

  // npm 随 Node 镜像自带；pnpm / yarn 靠 corepack 按 packageManager 拉起
  const bootstrap =
    pm === 'npm'
      ? `# 国内环境请打开镜像注释
# npm config set registry https://registry.npmmirror.com
`
      : `# 国内环境请打开镜像注释
# npm config set registry https://registry.npmmirror.com
# export COREPACK_NPM_REGISTRY=https://registry.npmmirror.com

npm install -g corepack # node@25 开始不再内置 corepack
corepack enable # package.json => packageManager
`;

  return `#!/usr/bin/env sh

set -ex

${bootstrap}${installDev}
${exec} tsc
${exec} tsc-alias --resolve-full-paths
node ./scripts/build-minify.mjs
node ./scripts/build-fix-source-map.mjs
rm -rf src
mv build/src .
${installProd}
rm -rf node_modules/@types node_modules/*/*.d.ts
`;
};

const PACKAGE_MANAGER_FALLBACK: Record<PackageManager, string> = {
  pnpm: '12.26.0',
  yarn: '1.22.22',
  npm: '12.2.3',
};

/** 从 registry 取 latest，避免调用本机 npm（预发布 Node 上会触发 devEngines / 兼容性警告） */
export const resolvePackageManagerVersion = async (
  pm: PackageManager,
): Promise<string> => {
  const fallback = PACKAGE_MANAGER_FALLBACK[pm];
  try {
    const res = await fetch(`https://registry.npmjs.org/${pm}`);
    if (!res.ok) return fallback;
    const data = (await res.json()) as {
      'dist-tags'?: Record<string, string>;
    };
    return data['dist-tags']?.['latest'] ?? fallback;
  } catch {
    return fallback;
  }
};

const DOCKER_LIBRARY_IMAGES = ['mysql', 'redis', 'postgres', 'mongo'] as const;

/** MySQL 用 lts（latest 为 innovation）；其余用 latest */
const DOCKER_LIBRARY_ALIAS: Record<
  (typeof DOCKER_LIBRARY_IMAGES)[number],
  string
> = {
  mysql: 'lts',
  redis: 'latest',
  postgres: 'latest',
  mongo: 'latest',
};

/** 钉到 major.minor（如 9.7 / 8.12）；无二段 tag 时从更细版本截断 */
const pickMajorMinorVersionTag = (tags: string[]): string | undefined => {
  const majorMinor = tags.filter((t) => /^\d+\.\d+$/.test(t));
  if (majorMinor.length > 0) {
    return [...majorMinor].sort((a, b) => compareSemver(b, a))[0];
  }
  const finer = tags.filter((t) => /^\d+(\.\d+){2,}$/.test(t));
  if (finer.length === 0) return undefined;
  const best = [...finer].sort((a, b) => compareSemver(b, a))[0]!;
  const [maj, min] = best.split('.');
  return `${maj}.${min}`;
};

const resolveDockerLibraryTag = async (
  image: (typeof DOCKER_LIBRARY_IMAGES)[number],
): Promise<string> => {
  const alias = DOCKER_LIBRARY_ALIAS[image];
  const url = `https://raw.githubusercontent.com/docker-library/official-images/master/library/${image}`;
  let res: Response;
  try {
    res = await fetch(url);
  } catch (err) {
    throw new Error(
      `无法获取 ${image} 镜像版本（网络不可用）：${err instanceof Error ? err.message : String(err)}`,
    );
  }
  if (!res.ok) {
    throw new Error(`无法获取 ${image} 镜像版本：HTTP ${res.status}`);
  }
  const text = await res.text();
  for (const line of text.split('\n')) {
    const m = line.match(/^(?:Tags|SharedTags):\s*(.+)$/);
    if (!m?.[1]) continue;
    const tags = m[1]
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (!tags.includes(alias)) continue;
    const concrete = pickMajorMinorVersionTag(tags);
    if (concrete) return concrete;
  }
  throw new Error(
    `official-images/${image} 未找到别名 ${alias} 对应的 major.minor tag`,
  );
};

/**
 * 解析本地 docker-compose 依赖镜像最新 major.minor 并钉死（同 minor 内 patch 可跟；跨 minor 需清 volume）。
 * MySQL 取 LTS；Redis / Postgres / Mongo 取 latest。
 */
export const resolveDockerImageTags =
  async (): Promise<DockerComposeImages> => {
    const [mysql, redis, postgres, mongo] = await Promise.all(
      DOCKER_LIBRARY_IMAGES.map((image) => resolveDockerLibraryTag(image)),
    );
    return { mysql: mysql!, redis: redis!, postgres: postgres!, mongo: mongo! };
  };

/**
 * 查询 npm 上 `@aomex/common` 版本，整系 `@aomex/*` 共用。
 * 优先 `latest`；网络不可用或无标签时直接抛错。
 */
export const resolveAomexVersion = async (): Promise<string> => {
  let res: Response;
  try {
    res = await fetch('https://registry.npmjs.org/@aomex/common');
  } catch (err) {
    throw new Error(
      `无法获取 @aomex/* 版本（网络不可用）：${err instanceof Error ? err.message : String(err)}`,
    );
  }
  if (!res.ok) {
    throw new Error(`无法获取 @aomex/* 版本：HTTP ${res.status}`);
  }
  const data = (await res.json()) as {
    'dist-tags'?: Record<string, string>;
  };
  const tags = data['dist-tags'] ?? {};
  const version = tags['latest'];
  if (!version) {
    throw new Error('npm 上未找到 @aomex/common 的 latest 标签');
  }
  return version;
};

/** 查询 npm 上某包 latest 版本 */
export const resolveNpmLatest = async (pkg: string): Promise<string> => {
  let res: Response;
  try {
    res = await fetch(`https://registry.npmjs.org/${pkg}`);
  } catch (err) {
    throw new Error(
      `无法获取 ${pkg} 版本（网络不可用）：${err instanceof Error ? err.message : String(err)}`,
    );
  }
  if (!res.ok) {
    throw new Error(`无法获取 ${pkg} 版本：HTTP ${res.status}`);
  }
  const data = (await res.json()) as {
    'dist-tags'?: Record<string, string>;
  };
  const version = data['dist-tags']?.['latest'];
  if (!version) {
    throw new Error(`npm 上未找到 ${pkg} 的 latest 标签`);
  }
  return version;
};

const WHY_RUNNING_PKG = '@aomex-contrib/why-running';

/**
 * 解析脚手架所需的 `@aomex-contrib/*` latest（始终含 why-running；另含已选 OAuth 预设）。
 */
export const resolveAomexContribVersions = async (
  presets: OAuth2Preset[] = [],
): Promise<Record<string, string>> => {
  const out: Record<string, string> = {
    [WHY_RUNNING_PKG]: await resolveNpmLatest(WHY_RUNNING_PKG),
  };
  for (const meta of oauth2PresetMetas(presets)) {
    if (out[meta.npmPackage]) continue;
    out[meta.npmPackage] = await resolveNpmLatest(meta.npmPackage);
  }
  return out;
};

const compareSemver = (a: string, b: string): number => {
  const pa = a.split('.').map(Number);
  const pb = b.split('.').map(Number);
  for (let i = 0; i < 3; i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d !== 0) return d;
  }
  return 0;
};

/**
 * 查询 npm 上 `prisma` 最新稳定 7.x（不含预发布）。
 * Prisma 8 架构变更，故意不取 latest/8；网络不可用或无可用版本时直接抛错。
 */
export const resolvePrismaVersion = async (): Promise<string> => {
  let res: Response;
  try {
    res = await fetch('https://registry.npmjs.org/prisma');
  } catch (err) {
    throw new Error(
      `无法获取 prisma 版本（网络不可用）：${err instanceof Error ? err.message : String(err)}`,
    );
  }
  if (!res.ok) {
    throw new Error(`无法获取 prisma 版本：HTTP ${res.status}`);
  }
  const data = (await res.json()) as {
    versions?: Record<string, unknown>;
  };
  const latest7 = Object.keys(data.versions ?? {})
    .filter((v) => /^7\.\d+\.\d+$/.test(v))
    .sort(compareSemver)
    .at(-1);
  if (!latest7) {
    throw new Error('npm 上未找到可用的 prisma 7.x 稳定版本');
  }
  return latest7;
};

export const buildDependencyGroups = (
  opts: ScaffoldOptions,
  aomexVersion: string,
  prismaVersion?: string,
  aomexContribVersions?: Record<string, string>,
): { label: string; pkgs: string[]; dev?: boolean }[] => {
  const aomex = (name: string) => `${name}@${aomexVersion}`;
  const prisma = (name: string) => `${name}@${prismaVersion!}`;
  const enableWeb = opts.platforms.includes('web');
  const enableConsole = opts.platforms.includes('console');
  const enableWebsocket = opts.platforms.includes('websocket');

  const deps = new Set<string>([
    aomex('@aomex/common'),
    aomex('@aomex/cache'),
    aomex('@aomex/cache-redis-adapter'),
    aomex('@aomex/logger'),
  ]);
  const whyRunningVer = aomexContribVersions?.[WHY_RUNNING_PKG];
  if (!whyRunningVer) {
    throw new Error(`必须提供 ${WHY_RUNNING_PKG} 版本`);
  }
  deps.add(`${WHY_RUNNING_PKG}@${whyRunningVer}`);
  if (enableWeb) deps.add(aomex('@aomex/web'));
  if (enableConsole) deps.add(aomex('@aomex/console'));

  const devDeps = new Set<string>([
    'typescript@^7.0.2',
    'tsc-alias@^1.9.12',
    '@types/node@^26.6.11',
    'husky@^9.1.7',
    'prettier@^3.10.2',
    '@commitlint/cli@^21.3.0',
    '@commitlint/config-conventional@^21.3.0',
  ]);

  // 本地 start 用 tsx；镜像构建用 esbuild
  devDeps.add('tsx@^4.23.15');
  if (enableWeb) devDeps.add('esbuild@^0.28.2');
  if (enableWeb) {
    for (const plugin of opts.webPlugins) {
      switch (plugin) {
        case 'cors':
          deps.add(aomex('@aomex/cors'));
          break;
        case 'etag':
          deps.add(aomex('@aomex/etag'));
          break;
        case 'helmet':
          deps.add(aomex('@aomex/helmet'));
          break;
        case 'compress':
          deps.add(aomex('@aomex/compress'));
          break;
        case 'response-time':
          deps.add(aomex('@aomex/response-time'));
          break;
        case 'pretty-json':
          deps.add(aomex('@aomex/pretty-json'));
          break;
        case 'rate-limit':
          deps.add(aomex('@aomex/rate-limit'));
          break;
        case 'access-log':
          deps.add(aomex('@aomex/access-log'));
          break;
        case 'async-trace':
          deps.add(aomex('@aomex/async-trace'));
          break;
        case 'csrf':
          deps.add(aomex('@aomex/csrf'));
          break;
      }
    }

    if (opts.docsUI !== 'none' || opts.consoleMiddlewares.includes('openapi')) {
      deps.add(aomex('@aomex/openapi-generator'));
    }
    if (opts.docsUI === 'swagger') deps.add(aomex('@aomex/swagger-ui'));
    if (opts.docsUI === 'redoc') deps.add(aomex('@aomex/redoc-ui'));
    if (opts.docsUI === 'scalar') deps.add(aomex('@aomex/scalar-ui'));

    // auth / abuse 在 Web 项目始终生成
    deps.add(aomex('@aomex/auth'));
    deps.add(aomex('@aomex/auth-jwt-strategy'));
    deps.add(aomex('@aomex/abuse'));

    if (
      opts.auth.includes('oauth2') &&
      (opts.oauth2Client || opts.oauth2Presets.length > 0)
    ) {
      const metas = oauth2PresetMetas(opts.oauth2Presets);
      if (opts.oauth2Client || metas.some((m) => m.kind === 'oauth2')) {
        deps.add(aomex('@aomex/oauth2-client'));
      }
      if (metas.length > 0) {
        if (!aomexContribVersions) {
          throw new Error('启用登录集成时必须提供 aomexContribVersions');
        }
        for (const meta of metas) {
          const ver = aomexContribVersions[meta.npmPackage];
          if (!ver) {
            throw new Error(`缺少 ${meta.npmPackage} 版本`);
          }
          deps.add(`${meta.npmPackage}@${ver}`);
        }
      }
    }
  }

  if (enableWebsocket) {
    deps.add(aomex('@aomex/asyncapi-ui'));
    deps.add(aomex('@aomex/asyncapi-generator'));
    deps.add(aomex('@aomex/websocket'));
    deps.add(aomex('@aomex/websocket-ws-transport'));
    deps.add(aomex('@aomex/websocket-redis-hub'));
    deps.add(aomex('@aomex/rate-limit'));
    if (opts.webPlugins.includes('access-log')) {
      deps.add(aomex('@aomex/access-log'));
    }
  }

  if (enableConsole && opts.consoleMiddlewares.includes('cron')) {
    deps.add(aomex('@aomex/cron'));
  }

  if (opts.loggerTransports.includes('sentry')) {
    deps.add(aomex('@aomex/logger-sentry-transport'));
  }
  if (opts.loggerTransports.includes('telegram')) {
    deps.add(aomex('@aomex/logger-telegram-transport'));
  }

  if (opts.orm === 'prisma' && opts.prismaDatabase) {
    if (!prismaVersion) {
      throw new Error('选用 Prisma 时必须提供 prismaVersion');
    }
    deps.add(aomex('@aomex/prisma'));
    deps.add(prisma('@prisma/client'));
    devDeps.add(prisma('prisma'));
    devDeps.add('prisma-json-types-generator@^6.0.1');
    const meta = prismaAdapterMeta(opts.prismaDatabase);
    if (meta.adapterPkg) deps.add(prisma(meta.adapterPkg));
    for (const p of meta.driverPkgs) {
      deps.add(p);
    }
  }

  if (opts.orm === 'mongoose') {
    deps.add(aomex('@aomex/mongoose'));
    deps.add('mongoose@^8.24.10');
  }

  if (opts.cluster === 'pm2') {
    deps.add('pm2@^6.0.14');
  }

  return [
    { label: 'dependencies', pkgs: [...deps] },
    { label: 'dev dependencies', pkgs: [...devDeps], dev: true },
  ];
};

export const installCommand = (
  pm: PackageManager,
  pkgs: string[],
  dev?: boolean,
): string => {
  const list = pkgs.join(' ');
  if (pm === 'pnpm') return `pnpm add ${list}${dev ? ' -D' : ''}`;
  if (pm === 'yarn') return `yarn add ${list}${dev ? ' -D' : ''}`;
  return `npm install ${list}${dev ? ' --save-dev' : ''}`;
};
