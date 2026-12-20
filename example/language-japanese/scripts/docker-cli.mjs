import { spawn, spawnSync } from 'node:child_process';
import process from 'node:process';

/** @type {string[] | undefined} */
let cachedDockerCmd;

/** @returns {string[]} 如 ['docker'] 或 ['sudo', 'docker'] */
export const dockerCmd = () => {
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

/** @param {string[]} args @param {import('node:child_process').SpawnOptions} [opts] */
export const spawnDocker = (args, opts = {}) => {
  const cmd = dockerCmd();
  return spawn(cmd[0], [...cmd.slice(1), ...args], { stdio: 'inherit', ...opts });
};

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

/** @param {string} composeFile @param {string} aomexExec */
export const stopCronWithProgress = async (composeFile, aomexExec) => {
  const cmd = dockerCmd();
  const ps = spawnSync(
    cmd[0],
    [...cmd.slice(1), 'compose', '--file', composeFile, 'ps', '-q', 'cron'],
    { encoding: 'utf8' },
  );
  const containerIds = (ps.stdout ?? '').trim().split(/\s+/).filter(Boolean);
  // 无 running cron 时 exec 会失败，由调用方（如 cron:stop 脚本）自行处理空列表
  if (containerIds.length === 0) return;
  /** @type {unknown} */
  let failure;
  try {
    for (const id of containerIds) {
      runDockerOrThrow(['update', '--restart=no', id], dockerUpdateStdio);
    }
    runDockerOrThrow([
      'compose',
      '--file',
      composeFile,
      'exec',
      '-it',
      'cron',
      '/bin/sh',
      '-c',
      `${aomexExec} aomex cron:stop`,
    ]);
    // cron:stop 返回 ≠ 槽已释放；等到进程走完 pong / 主流程再 stop
    const deadline = Date.now() + 120_000;
    while (Date.now() < deadline) {
      const still = spawnSync(
        cmd[0],
        [
          ...cmd.slice(1),
          'compose',
          '--file',
          composeFile,
          'ps',
          '--status',
          'running',
          '--services',
        ],
        { encoding: 'utf8' },
      );
      const running = (still.stdout ?? '')
        .split(/\r?\n/)
        .map((line) => line.trim())
        .includes('cron');
      if (!running) break;
      await new Promise((r) => setTimeout(r, 500));
    }
    runDockerOrThrow(['compose', '--file', composeFile, 'stop', 'cron']);
  } catch (err) {
    failure = err;
  } finally {
    // stop 不删容器；无论成败都写回 unless-stopped（process.exit 不会跑 finally，故上面只抛错）
    for (const id of containerIds) {
      const code = runDocker(['update', '--restart=unless-stopped', id], {
        exitOnError: false,
        ...dockerUpdateStdio,
      });
      if (code !== 0 && failure == null) {
        const err = new Error(`docker update --restart=unless-stopped exited ${code}`);
        err.exitCode = code;
        failure = err;
      }
    }
  }
  if (failure != null) {
    const code =
      typeof failure === 'object' &&
      failure !== null &&
      'exitCode' in failure &&
      typeof failure.exitCode === 'number'
        ? failure.exitCode
        : 1;
    process.exit(code);
  }
};

export const CRON_COMPOSE_CANDIDATES = [
  'docker-compose-production.yml',
  'docker-compose-integration.yml',
];

/** 探测哪份部署 compose 里 cron 在跑（勿用本地 docker-compose.yml）。
 * production / integration 默认共用目录名作 project，ps 会命中同一容器；按容器 id 去重，避免 stats/stop 跑两遍。
 */
export const resolveRunningCronComposeFiles = () => {
  const seen = new Set();
  return CRON_COMPOSE_CANDIDATES.filter((composeFile) => {
    const cmd = dockerCmd();
    const result = spawnSync(
      cmd[0],
      [...cmd.slice(1), 'compose', '--file', composeFile, 'ps', '-q', 'cron'],
      { encoding: 'utf8' },
    );
    if (result.status !== 0) return false;
    const ids = (result.stdout ?? '').trim().split(/\s+/).filter(Boolean);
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
