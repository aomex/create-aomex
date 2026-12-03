import process from 'node:process';
import { defineConfig, env } from 'prisma/config';

try {
  // 仅 Prisma CLI（migrate / generate / db push）使用；业务进程走 node --env-file*
  process.loadEnvFile('.env');
} catch {
  // 生产 / CI 等环境可能没有 .env，依赖已注入的环境变量
}

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
  },
  datasource: {
    url: env('DATABASE_URL'),
  },
});
