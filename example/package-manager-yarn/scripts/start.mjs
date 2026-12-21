import { copyFileSync, existsSync } from 'node:fs';
import process from 'node:process';
import {
  downCompose,
  runCronStop,
  startLocalCli,
  startLocalWeb,
  upCompose,
  waitChildrenOrKill,
} from '@aomex-contrib/project-tools';

const composeFile = 'docker-compose.yml';

if (!existsSync('.env')) {
  copyFileSync('.env.example', '.env');
}

upCompose(composeFile);

const gracefulShutdownMs = 10_000;
const api = startLocalWeb('src/web.ts', { gracefulShutdownMs });
const cron = startLocalCli('cron:start', { gracefulShutdownMs });

process.on('SIGINT', async () => {
  console.error('\nShutting down...\n');
  api.kill('SIGINT');
  // 比直接 SIGINT cron 更好：等任务把 isAlive() 收完再退出
  const cronExitCode = await runCronStop('cron');
  await waitChildrenOrKill([api, cron], gracefulShutdownMs);
  downCompose(composeFile);
  process.exit(cronExitCode);
});
