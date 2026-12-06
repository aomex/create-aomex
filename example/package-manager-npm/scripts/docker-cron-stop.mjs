import { execFileSync } from 'node:child_process';
import process from 'node:process';

const run = (file, args) => {
  console.log('+', file, ...args);
  execFileSync(file, args, { stdio: 'inherit' });
};

const sudoDocker = (...args) => run('sudo', ['docker', ...args]);

/** aomex cron:stop / cron:stats：常以 130（SIGINT）结束；也可能是 137（SIGKILL） */
const ignoreExit = (fn, codes = [130, 137]) => {
  try {
    fn();
  } catch (err) {
    const status = err && typeof err === 'object' && 'status' in err ? err.status : undefined;
    if (!codes.includes(status)) throw err;
  }
};

const isCronRunning = (composeFile) => {
  try {
    const out = execFileSync(
      'sudo',
      ['docker', 'compose', '--file', composeFile, 'ps', '--status', 'running', '--services'],
      { encoding: 'utf8' },
    );
    return out
      .split('\n')
      .map((s) => s.trim())
      .includes('cron');
  } catch {
    return false;
  }
};

const CRON_COMPOSE_CANDIDATES = ['docker-compose-production.yml', 'docker-compose-integration.yml'];

/** 探测当前哪份部署 compose 里的 cron 在跑（勿用本地 docker-compose.yml） */
const resolveRunningCronComposeFiles = () =>
  CRON_COMPOSE_CANDIDATES.filter((file) => isCronRunning(file));

/** exit 130/137 可忽略；再 compose stop，避免 unless-stopped 因主进程退出而把容器拉起 */
const gracefulCronStop = (composeFile) => {
  if (!isCronRunning(composeFile)) return;
  ignoreExit(() =>
    sudoDocker(
      'compose',
      '--file',
      composeFile,
      'exec',
      '-it',
      'cron',
      '/bin/sh',
      '-c',
      'npm exec -- aomex cron:stop',
    ),
  );
  sudoDocker('compose', '--file', composeFile, 'stop', 'cron', '--timeout', '0');
};

const composeFiles = resolveRunningCronComposeFiles();
if (composeFiles.length === 0) {
  console.error(
    'no running cron service (checked docker-compose-production.yml / docker-compose-integration.yml)',
  );
  process.exit(0);
}

for (const composeFile of composeFiles) {
  gracefulCronStop(composeFile);
}
