import { execSync, spawn } from 'node:child_process';
import { copyFileSync, existsSync } from 'node:fs';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { sleep } from '@aomex/common';

if (!existsSync('.env')) {
  copyFileSync('.env.example', '.env');
}

execSync('docker compose -f docker-compose.yml up --wait', { stdio: 'inherit' });
const healthCheck = execSync('docker compose -f docker-compose.yml ps', { encoding: 'utf8' });
if (healthCheck.includes('unhealthy')) process.exit(1);

execSync('pnpm prisma generate', { stdio: 'inherit' });
if (existsSync('prisma/migrations')) {
  execSync('pnpm prisma migrate deploy', { stdio: 'inherit' });
} else if (existsSync('prisma/schema.prisma')) {
  execSync('pnpm prisma db push', { stdio: 'inherit' });
}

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
// node --watch 会监听到 volumes，原因未知，换成 tsx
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
// 等同 `pnpm aomex cron:start`，额外挂上本地开发旗标
const cron = spawn(
  'node',
  [...devOnlyArgs, './node_modules/@aomex/console/bin.mjs', 'cron:start'],
  spawnOpts,
);
const children = [web, cron];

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
  console.error('\nShutting down...\n');
  web.kill('SIGINT');
  // 比直接 SIGINT cron 更好：等任务把 isAlive() 收完再退出
  try {
    execSync('pnpm aomex cron:stop', { stdio: 'inherit' });
  } catch {
    // 双 Ctrl+C / cron 已退出等：继续后面的等待与强杀
  }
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
