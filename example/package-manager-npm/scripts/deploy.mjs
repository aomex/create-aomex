import { runDocker, stopCronWithProgress } from './docker-cli.mjs';

const env = process.argv[2];
if (!env) {
  console.error('usage: node scripts/deploy.mjs <production|integration>');
  process.exit(1);
}

const projectName = 'snapshot-demo';
const composeFile = `docker-compose-${env}.yml`;

runDocker(['build', '--tag', `${projectName}:${env}`, '--file', `Dockerfile.${env}`, '.']);
await stopCronWithProgress(composeFile, 'npm exec --');
runDocker(['compose', '--file', composeFile, 'stop', 'api']);
runDocker(['compose', '--file', composeFile, 'up', '-d', '--remove-orphans']);
