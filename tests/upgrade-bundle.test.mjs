import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { buildUpgrade, upgradeFiles } from '../scripts/build-upgrade.mjs';

test('the copyable upgrade contains the current six migrations in dependency order', async () => {
  const generated = await buildUpgrade();
  const saved = (
    await readFile(new URL('../sql/upgrade-existing-gather.sql', import.meta.url), 'utf8')
  ).replaceAll('\r\n', '\n');
  assert.equal(saved, generated);
  let previous = -1;
  for (const file of upgradeFiles) {
    const position = generated.indexOf(`: migrations/${file}`);
    assert.ok(position > previous, `${file} follows its prerequisite`);
    previous = position;
  }
  assert.equal((generated.match(/^begin;$/gm) || []).length, 1);
  assert.equal((generated.match(/^commit;$/gm) || []).length, 1);
  assert.equal((generated.match(/^rollback;$/gm) || []).length, 0);
  assert.ok(
    !/create table public\.gather_planners|insert into public\.gather_planners/i.test(generated),
  );
});
