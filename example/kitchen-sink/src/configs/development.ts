import process from 'node:process';
import { createEnvReader } from '@aomex/common';
import { baseConfig, type AppConfig, type EnvSecrets } from './shared';

/** 加载项目根目录 .env 到 process.env */
process.loadEnvFile('.env');

const secrets = createEnvReader<EnvSecrets>(process.env);

export const development: AppConfig = {
  ...baseConfig,
  database: secrets('DATABASE_URL'),
  redis: {
    host: 'localhost',
    port: 6379,
    password: secrets('REDIS_PASSWORD'),
    db: 0,
  },
  oauth: {
    github: {
      clientId: secrets('GITHUB_CLIENT_ID'),
      clientSecret: secrets('GITHUB_CLIENT_SECRET'),
    },
    google: {
      clientId: secrets('GOOGLE_CLIENT_ID'),
      clientSecret: secrets('GOOGLE_CLIENT_SECRET'),
    },
  },
  logger: {
    webhookUrl: secrets('LOG_WEBHOOK_URL'),
    sentryDsn: secrets('SENTRY_DSN'),
    telegram: {
      botToken: secrets('TELEGRAM_BOT_TOKEN'),
      chatId: secrets('TELEGRAM_CHAT_ID'),
    },
  },
};
