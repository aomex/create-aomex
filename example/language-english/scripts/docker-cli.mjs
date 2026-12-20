import { spawnSync } from 'node:child_process';
import process from 'node:process';

/** @type {string[] | undefined} */
let cachedDockerCmd;

/** @returns {string[]} 如 ['docker'] 或 ['sudo', 'docker'] */
const dockerCmd = () => {
  if (cachedDockerCmd) return cachedDockerCmd;
  if (spawnSync('docker', ['info'], { stdio: 'ignore' }).status === 0) {
    return (cachedDockerCmd = ['docker']);
  }
  if (spawnSync('sudo', ['-n', 'docker', 'info'], { stdio: 'ignore' }).status === 0) {
    return (cachedDockerCmd = ['sudo', 'docker']);
  }
  // 可能要输入密码：stdio inherit 才能提示
  if (spawnSync('sudo', ['docker', 'info'], { stdio: 'inherit' }).status === 0) {
    return (cachedDockerCmd = ['sudo', 'docker']);
  }
  console.error('docker unavailable (need docker permission or sudo)');
  process.exit(1);
};

/**
 * @param {string[]} args
 * @param {{ exitOnError?: boolean } & import('node:child_process').SpawnSyncOptions} [opts]
 */
export const runDocker = (args, opts = {}) => {
  const { exitOnError = true, ...spawnOpts } = opts;
  const cmd = dockerCmd();
  const result = spawnSync(cmd[0], [...cmd.slice(1), ...args], {
    stdio: 'inherit',
    ...spawnOpts,
  });
  const code = result.status ?? 1;
  if (exitOnError && code !== 0) process.exit(code);
  return code;
};

/** @param {string} composeFile */
const cronContainerIds = (composeFile) => {
  const cmd = dockerCmd();
  const result = spawnSync(
    cmd[0],
    [...cmd.slice(1), 'compose', '--file', composeFile, 'ps', '-q', 'cron'],
    { encoding: 'utf8' },
  );
  if (result.status !== 0) return [];
  return (result.stdout ?? '').trim().split(/\s+/).filter(Boolean);
};

/** aomex cron:stop：常以 130（SIGINT）结束；也可能是 137（SIGKILL） */
const isIgnorableCronCliExit = (code) => code === 0 || code === 130 || code === 137;

/** docker update 成功会打印容器 id；只藏 stdout，stderr 仍可见 */
const dockerUpdateStdio = { stdio: ['inherit', 'ignore', 'inherit'] };

/** 失败抛错（带 exitCode），便于 finally；勿在此 process.exit */
const runDockerOrThrow = (args, opts = {}) => {
  const code = runDocker(args, { exitOnError: false, ...opts });
  if (code !== 0) {
    const err = new Error(`docker ${args.join(' ')} exited ${code}`);
    err.exitCode = code;
    throw err;
  }
};

/** @param {unknown} err */
const exitCodeOf = (err) =>
  err && typeof err === 'object' && 'exitCode' in err && typeof err.exitCode === 'number'
    ? err.exitCode
    : 1;

/** @param {string} composeFile @param {string} aomexExec */
export const stopCronWithProgress = async (composeFile, aomexExec) => {
  const containerIds = cronContainerIds(composeFile);
  // 无 running cron 时 exec 会失败，由调用方（如 cron:stop 脚本）自行处理空列表
  if (containerIds.length === 0) return;
  let exitCode = 0;
  // 进度表 / 等待排空时 Ctrl+C 勿让 Node 被信号打死，否则 finally 写不回 unless-stopped
  const ignoreSigint = () => {};
  process.on('SIGINT', ignoreSigint);
  try {
    for (const id of containerIds) {
      runDockerOrThrow(['update', '--restart=no', id], dockerUpdateStdio);
    }
    // exit 130/137 可忽略；停机指令已发出，随后 compose stop
    const stopCli = runDocker(
      [
        'compose',
        '--file',
        composeFile,
        'exec',
        '-it',
        'cron',
        '/bin/sh',
        '-c',
        `${aomexExec} aomex cron:stop`,
      ],
      { exitOnError: false },
    );
    if (!isIgnorableCronCliExit(stopCli)) {
      const err = new Error(
        `docker compose --file ${composeFile} exec cron aomex cron:stop exited ${stopCli}`,
      );
      err.exitCode = stopCli;
      throw err;
    }
    // cron:stop 返回后主进程多已在退出；compose stop 用默认宽限收尾并定 desired=stopped
    runDockerOrThrow(['compose', '--file', composeFile, 'stop', 'cron']);
  } catch (err) {
    exitCode = exitCodeOf(err);
  } finally {
    // stop 不删容器；无论成败都写回 unless-stopped（process.exit 不会跑 finally，故上面只抛错）
    for (const id of containerIds) {
      const code = runDocker(['update', '--restart=unless-stopped', id], {
        exitOnError: false,
        ...dockerUpdateStdio,
      });
      if (code !== 0 && exitCode === 0) exitCode = code;
    }
    process.off('SIGINT', ignoreSigint);
  }
  if (exitCode !== 0) process.exit(exitCode);
};

const CRON_COMPOSE_CANDIDATES = ['docker-compose-production.yml', 'docker-compose-integration.yml'];

/** 探测哪份部署 compose 里 cron 在跑（勿用本地 docker-compose.yml）。
 * production / integration 默认共用目录名作 project，ps 会命中同一容器；按容器 id 去重，避免 stats/stop 跑两遍。
 */
const resolveRunningCronComposeFiles = () => {
  const seen = new Set();
  return CRON_COMPOSE_CANDIDATES.filter((composeFile) => {
    const ids = cronContainerIds(composeFile);
    if (ids.length === 0) return false;
    const key = ids.slice().sort().join(',');
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
};

/** 探测正在跑的 cron compose；没有则打印一次并按调用方退出码结束 */
export const requireRunningCronComposeFiles = (emptyExitCode) => {
  const composeFiles = resolveRunningCronComposeFiles();
  if (composeFiles.length === 0) {
    console.error(
      'no running cron service (checked docker-compose-production.yml / docker-compose-integration.yml)',
    );
    process.exit(emptyExitCode);
  }
  return composeFiles;
};
