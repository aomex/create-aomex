import { loadEnvFile } from 'node:process';

try {
  loadEnvFile('.env');
} catch (err) {
  if (err?.code !== 'ENOENT') throw err;
}
