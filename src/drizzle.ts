import { articleOpenapiBlocks, scaffoldText } from './scaffold-locale';
import type { DefaultLanguage, DrizzleDatabase } from './types';

export const drizzleAdapterMeta = (
  db: DrizzleDatabase,
): {
  driverPkgs: string[];
  importLines: string[];
  createClient: string;
  init: string;
  destroy: string;
} => {
  switch (db) {
    case 'mysql':
      return {
        driverPkgs: ['mysql2@^3.27.0'],
        importLines: [
          `import { drizzle } from 'drizzle-orm/mysql2';`,
          `import mysql from 'mysql2/promise';`,
        ],
        createClient: `const pool = mysql.createPool(configs.database);
const client = drizzle({ client: pool });`,
        init: `async () => {
    await pool.query('SELECT 1');
  }`,
        destroy: `() => pool.end()`,
      };
    case 'postgresql':
      return {
        driverPkgs: ['postgres@^4.3.0'],
        importLines: [
          `import { drizzle } from 'drizzle-orm/postgres-js';`,
          `import postgres from 'postgres';`,
        ],
        createClient: `const client = postgres(configs.database);
const drizzleClient = drizzle(client);`,
        init: `async () => {
    await client\`SELECT 1\`;
  }`,
        destroy: `() => client.end()`,
      };
    case 'sqlite':
      return {
        driverPkgs: ['better-sqlite3@^13.2.0'],
        importLines: [
          `import { drizzle } from 'drizzle-orm/better-sqlite3';`,
          `import Database from 'better-sqlite3';`,
        ],
        createClient: `const sqlite = new Database(configs.database.replace(/^file:/, ''));
const client = drizzle({ client: sqlite });`,
        init: `() => {
    sqlite.prepare('SELECT 1').get();
  }`,
        destroy: `() => {
    sqlite.close();
  }`,
      };
  }
};

export const generateDrizzleSchema = (db: DrizzleDatabase): string => {
  if (db === 'mysql') {
    return `import { rule } from '@aomex/common';
import { withValidator } from '@aomex/drizzle';
import {
  boolean,
  int,
  json,
  mysqlTable,
  text,
  timestamp,
  varchar,
} from 'drizzle-orm/mysql-core';

export const articleModel = mysqlTable('article', {
  id: int().autoincrement().primaryKey(),
  title: varchar({ length: 191 }).notNull(),
  content: text().notNull(),
  summary: varchar({ length: 191 }),
  published: boolean().notNull().default(false),
  tags: withValidator(json(), rule.array(rule.string())),
  created_at: timestamp().notNull().defaultNow(),
  updated_at: timestamp().notNull().defaultNow().onUpdateNow(),
});
`;
  }

  if (db === 'postgresql') {
    return `import { rule } from '@aomex/common';
import { withValidator } from '@aomex/drizzle';
import {
  boolean,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
  varchar,
} from 'drizzle-orm/pg-core';

export const articleModel = pgTable('article', {
  id: serial().primaryKey(),
  title: varchar({ length: 191 }).notNull(),
  content: text().notNull(),
  summary: varchar({ length: 191 }),
  published: boolean().notNull().default(false),
  tags: withValidator(jsonb(), rule.array(rule.string())),
  created_at: timestamp({ withTimezone: true }).notNull().defaultNow(),
  updated_at: timestamp({ withTimezone: true }).notNull().defaultNow(),
});
`;
  }

  return `import { rule } from '@aomex/common';
import { withValidator } from '@aomex/drizzle';
import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

export const articleModel = sqliteTable('article', {
  id: integer().primaryKey({ autoIncrement: true }),
  title: text().notNull(),
  content: text().notNull(),
  summary: text(),
  published: integer({ mode: 'boolean' }).notNull().default(false),
  tags: withValidator(text({ mode: 'json' }), rule.array(rule.string())),
  created_at: integer({ mode: 'timestamp' })
    .notNull()
    .$defaultFn(() => new Date()),
  updated_at: integer({ mode: 'timestamp' })
    .notNull()
    .$defaultFn(() => new Date())
    .$onUpdateFn(() => new Date()),
});
`;
};

export const generateDrizzleClient = (db: DrizzleDatabase): string => {
  const meta = drizzleAdapterMeta(db);
  const clientVar = db === 'postgresql' ? 'drizzleClient' : 'client';
  return `import { registerLifecycle } from '@aomex/common';
import { withDrizzleTransactionContext } from '@aomex/drizzle';
${meta.importLines.join('\n')}
import { configs } from '@/configs';

${meta.createClient}

// 添加事务上下文，transaction() 回调内继续用 db，不必传 tx
export const db = withDrizzleTransactionContext(${clientVar});

/**
 * 管理 Drizzle 连接生命周期；业务代码仍可 \`import { db } from '@/services/drizzle.service'\`。
 */
await registerLifecycle({
  onInit: ${meta.init},
  onDestroy: ${meta.destroy},
});
`;
};

export const generateDrizzleConfig = (db: DrizzleDatabase): string => {
  const dialect = db === 'postgresql' ? 'postgresql' : db;
  const sqliteUrl =
    db === 'sqlite'
      ? `url: (process.env['DATABASE_URL'] ?? 'file:./dev.db').replace(/^file:/, ''),`
      : `url: process.env['DATABASE_URL']!,`;
  return `import 'dotenv/config';
import { defineConfig } from 'drizzle-kit';

export default defineConfig({
  out: './drizzle',
  schema: './src/models/*.model.ts',
  dialect: '${dialect}',
  dbCredentials: {
    ${sqliteUrl}
  },
});
`;
};

export const generateDrizzleArticleSchema = (): string => {
  return `import { drizzleInput, drizzleOutput } from '@aomex/drizzle';
import { articleModel } from '@/models/article.model';

const input = drizzleInput(articleModel)
  .extend('title', (v) => v.trim().length({ min: 5, max: 50 }))
  .extend('summary', (v) => v.trim().length({ max: 200 }));
const output = drizzleOutput(articleModel);

export const articleResponse = output;

export const articleCreateBody = input.pick('title', 'content', 'summary', 'published', 'tags');

export const articleUpdateBody = articleCreateBody.partial();
`;
};

export const generateDrizzleArticleService = (db: DrizzleDatabase): string => {
  const createBody =
    db === 'mysql'
      ? `    const [created] = await db.insert(articleModel).values(data).$returningId();
    const row = await this.findArticleById(created!.id);
    if (!row) throw new Error('创建文章失败');
    return row;`
      : `    const [row] = await db.insert(articleModel).values(data).returning();
    return row!;`;

  const updateSet =
    db === 'mysql' ? 'data' : '{ ...data, updated_at: new Date() }';
  const updateBody =
    db === 'mysql'
      ? `    await db.update(articleModel).set(${updateSet}).where(eq(articleModel.id, id));
    return await this.findArticleById(id);`
      : `    const [row] = await db
      .update(articleModel)
      .set(${updateSet})
      .where(eq(articleModel.id, id))
      .returning();
    return row ?? null;`;

  const deleteBody =
    db === 'mysql'
      ? `    const row = await this.findArticleById(id);
    if (!row) return null;
    await db.delete(articleModel).where(eq(articleModel.id, id));
    return row;`
      : `    const [row] = await db.delete(articleModel).where(eq(articleModel.id, id)).returning();
    return row ?? null;`;

  return `import { Service } from '@aomex/common';
import { desc, eq } from 'drizzle-orm';
import { articleModel } from '@/models/article.model';
import { db } from '@/services/drizzle.service';
import { remember } from './cache.service';

export default class ArticleService extends Service {
  async findArticles() {
    return await db.select().from(articleModel).orderBy(desc(articleModel.id));
  }

  @remember(2_000)
  async findArticleById(id: number) {
    const [row] = await db
      .select()
      .from(articleModel)
      .where(eq(articleModel.id, id))
      .limit(1);
    return row ?? null;
  }

  async createArticle(data: typeof articleModel.$inferInsert) {
${createBody}
  }

  async updateArticle(id: number, data: Partial<typeof articleModel.$inferInsert>) {
${updateBody}
  }

  async deleteArticle(id: number) {
${deleteBody}
  }
}
`;
};

export const generateDrizzleArticleRouter = (
  language: DefaultLanguage,
  enrichOpenapi = false,
): string => {
  const { articleNotFound } = scaffoldText(language);
  const idRule = 'rule.int()';

  if (!enrichOpenapi) {
    return `import { rule } from '@aomex/common';
import { body, params, response, Router } from '@aomex/web';
import { services } from '@/services';
import {
  articleCreateBody,
  articleResponse,
  articleUpdateBody,
} from '@/schemas/article.schema';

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
    const article = await services.article.createArticle(ctx.body);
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
    response({
      statusCode: 404,
      description: '${articleNotFound}',
    }),
  ],
  action: async (ctx) => {
    const article = await services.article.updateArticle(ctx.params.id, ctx.body);
    if (!article) return ctx.throw(404);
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

  const oa = articleOpenapiBlocks(language, '1');
  const idParam = oa.idParam(idRule);

  return `import { rule } from '@aomex/common';
import { body, params, response, Router } from '@aomex/web';
import { services } from '@/services';
import {
  articleCreateBody,
  articleResponse,
  articleUpdateBody,
} from '@/schemas/article.schema';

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
    const article = await services.article.createArticle(ctx.body);
    ctx.send(201, article);
  },
});

router.patch('/:id', {
${oa.update}
  mount: [
    ${idParam},
    body(articleUpdateBody),
${oa.updateResponse}
    response({
      statusCode: 404,
      description: '${articleNotFound}',
    }),
  ],
  action: async (ctx) => {
    const article = await services.article.updateArticle(ctx.params.id, ctx.body);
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
`;
};
