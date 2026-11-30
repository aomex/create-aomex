import { baseConfig, type AppConfig } from './shared';

const nodeEnv = baseConfig.environment;

const configList = await import(`./${nodeEnv}.js`);

export const configs = configList[nodeEnv] as AppConfig;
