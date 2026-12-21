import assert from 'node:assert/strict';
import test from 'node:test';
import { withTimeout } from '../src/lib/loading.js';

test('a hung access request becomes an actionable timeout instead of checking forever', async () => {
  await assert.rejects(
    withTimeout(new Promise(() => {}), 'Checking church access', 5),
    (error) =>
      error.code === 'GATHER_REQUEST_TIMEOUT' &&
      /saved plans have not been changed/.test(error.message),
  );
});
test('a successful read and its original errors pass through without mutation', async () => {
  const snapshot = { version: 7 };
  assert.equal(await withTimeout(Promise.resolve(snapshot), 'Read', 100), snapshot);
  const original = new Error('Missing privacy upgrade');
  await assert.rejects(
    withTimeout(Promise.reject(original), 'Read', 100),
    (error) => error === original,
  );
});
