import { runDocker, stopCronWithProgress } from '@aomex-contrib/project-tools';

const apiServiceName = 'api';
const cronServiceName = 'cron';

const env = process.argv[2];
const target = process.argv[3];
if (!env || (target && target !== apiServiceName && target !== cronServiceName)) {
  console.error(`usage: node scripts/deploy.mjs <env> [${apiServiceName}|${cronServiceName}]`);
  process.exit(1);
}

const projectName = 'snapshot-demo';
const composeFile = `docker-compose-${env}.yml`;

runDocker(['build', '--tag', `${projectName}:${env}`, '--file', `Dockerfile.${env}`, '.']);
if (!target || target === cronServiceName) {
  const stopCode = await stopCronWithProgress(composeFile, 'npm exec --', cronServiceName);
  if (stopCode !== 0) process.exit(stopCode);
}
if (!target || target === apiServiceName) {
  runDocker(['compose', '--file', composeFile, 'stop', apiServiceName]);
}
if (!target) {
  runDocker(['compose', '--file', composeFile, 'up', '-d', '--remove-orphans']);
} else {
  runDocker(['compose', '--file', composeFile, 'up', target, '-d']);
}
