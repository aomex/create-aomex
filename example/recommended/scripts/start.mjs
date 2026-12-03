import { execSync, spawn } from 'node:child_process';
import { copyFileSync, existsSync } from 'node:fs';
import process from 'node:process';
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

// detached：避免终端 SIGINT 同时打到 --watch watcher/worker
// NODE_OPTIONS：本地 DX（trace-warnings；关停超时 dump：@aomex-contrib/why-running）
const spawnOpts = {
  detached: true,
  stdio: ['ignore', 'inherit', 'inherit'],
  env: {
    ...process.env,
    NODE_OPTIONS: [
      process.env.NODE_OPTIONS,
      '--trace-warnings',
      '--import @aomex-contrib/why-running/register',
    ]
      .filter(Boolean)
      .join(' '),
  },
};
const children = [
  spawn(
    'node',
    [
      '--config-file=node.config.json',
      '--env-file=.env',
      '--import',
      'tsx/esm',
      '--watch',
      '--watch-path=src',
      '--watch-path=.env',
      'src/web.ts',
    ],
    spawnOpts,
  ),
  spawn('pnpm', ['aomex', 'cron:start'], spawnOpts),
];

const alive = (child) => child.exitCode == null && child.signalCode == null;
const waitExit = (child) =>
  new Promise((resolve) => (alive(child) ? child.once('exit', resolve) : resolve()));
// 强杀整组以清 --watch worker；优雅退出用 child.kill(SIGINT)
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
  for (const child of children) child.kill('SIGINT');
  const waitExits = Promise.all(children.map(waitExit));
  const timedOut = await Promise.race([waitExits.then(() => false), sleep(5_000).then(() => true)]);
  if (timedOut) {
    for (const child of children) {
      if (alive(child)) killGroup(child, 'SIGKILL');
    }
    await waitExits;
  }
  execSync('docker compose -f docker-compose.yml down', { stdio: 'inherit' });
  process.exit(0);
});
