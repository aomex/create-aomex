import { requireRunningCronComposeFiles, stopCronWithProgress } from './docker-cli.mjs';

const composeFiles = requireRunningCronComposeFiles(0);

for (const composeFile of composeFiles) {
  await stopCronWithProgress(composeFile, 'npm exec --');
}
