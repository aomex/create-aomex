import process from 'node:process';
import { createEnvReader } from '@aomex/common';
import { baseConfig, type AppConfig, type EnvSecrets } from './shared';

/**
 * 密钥配置请放 .env.integration，需在集成服务器手动创建文件。
 * 有条件请用 AWS Secret Manager 或者 Vault 配合IP白名单存储密钥。
 */
const secrets = createEnvReader<EnvSecrets>(process.env);

export const integration: AppConfig = {
  ...baseConfig,
  database: secrets('DATABASE_URL'),
  redis: {
    host: secrets('REDIS_HOST'),
    port: 6379,
    password: secrets('REDIS_PASSWORD'),
    db: 0,
  },
};
