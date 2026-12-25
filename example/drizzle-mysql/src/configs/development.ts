import process from 'node:process';
import { createEnvReader } from '@aomex/common';
import { baseConfig, type AppConfig, type EnvSecrets } from './shared';

const secrets = createEnvReader<EnvSecrets>(process.env);

export const development: AppConfig = {
  ...baseConfig,
  database: secrets('DATABASE_URL'),
  redis: {
    host: secrets('REDIS_HOST'),
    port: 6379,
    password: secrets('REDIS_PASSWORD'),
    db: 0,
  },
};
