import { mkdir, copyFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const outputRoot = resolve(projectRoot, 'dist');

// These legacy browser services are intentionally kept as plain JavaScript.
// React imports their APIs through src/lib/gather.js.
const publicFiles = [
  'config.js',
  'planner.js',
  'access.js',
  'auth.js',
  'assets/gather-logo.png',
  'assets/gather-icon-32.png',
  'assets/gather-icon-192.png',
];

for (const file of publicFiles) {
  const destination = resolve(outputRoot, file);
  await mkdir(dirname(destination), { recursive: true });
  await copyFile(resolve(projectRoot, file), destination);
}
