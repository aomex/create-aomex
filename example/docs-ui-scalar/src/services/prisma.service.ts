import { registerLifecycle } from '@aomex/common';
import { PrismaClient } from '@/generated/prisma/client';
import { PrismaMariaDb } from '@prisma/adapter-mariadb';
import { configs } from '@/configs';

const parsed = new URL(configs.database);
const adapter = new PrismaMariaDb({
  host: parsed.hostname,
  port: parseInt(parsed.port || '3306', 10),
  user: decodeURIComponent(parsed.username),
  password: decodeURIComponent(parsed.password),
  database: decodeURIComponent(parsed.pathname.slice(1)),
  connectionLimit: configs.runtime === 'cli' ? 10 : 40,
  acquireTimeout: 10_000,
  allowPublicKeyRetrieval: true,
});

export const prisma = new PrismaClient({
  adapter,
  log: ['warn', 'error'],
});

/**
 * 管理 Prisma 连接生命周期；业务代码仍可 `import { prisma } from '@/services/prisma.service'`。
 */
await registerLifecycle({
  onInit: () => prisma.$connect(),
  onDestroy: () => prisma.$disconnect(),
});
