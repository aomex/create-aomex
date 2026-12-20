import { requireRunningCronComposeFiles, runDocker } from './docker-cli.mjs';

const composeFiles = requireRunningCronComposeFiles(1);

// aomex cron:stats 常以 130（SIGINT）结束，忽略
for (const composeFile of composeFiles) {
  runDocker(
    [
      'compose',
      '--file',
      composeFile,
      'exec',
      '-it',
      'cron',
      '/bin/sh',
      '-c',
      'npm exec -- aomex cron:stats',
    ],
    { exitOnError: false },
  );
}
