import process from 'node:process';
import { createEnvReader } from '@aomex/common';
import type { RedisOptions } from '@aomex/cache-redis-adapter';

const env = createEnvReader<{
  AOMEX_RUNTIME: typeof process.env.AOMEX_RUNTIME;
  NODE_ENV?: 'development' | 'production' | 'integration';
  PORT?: string;
}>(process.env);

/**
 * 多环境共用的基底配置。
 * 各环境文件通过 `...baseConfig` 展开后，再覆盖本环境特有项。
 */
export const baseConfig = {
  environment: env('NODE_ENV', 'development'),
  runtime: env.optional('AOMEX_RUNTIME'),
  http_port: Number(env('PORT', '3000')),
};

type BaseConfig = typeof baseConfig;

/**
 * 各环境密钥配置，来自.env*、Aws Secret Manager、Vault 等。
 */
export type EnvSecrets = {
  DATABASE_URL: string;
  REDIS_HOST: string;
  REDIS_PASSWORD: string;
};

/**
 * 应用运行时配置
 */
export interface AppConfig extends BaseConfig {
  database: string;
  redis: RedisOptions;
}
