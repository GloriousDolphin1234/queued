import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
test('files in index.html carry the hash of what is in them', () => {
  const r = spawnSync(process.execPath, [fileURLToPath(new URL('../tools/stamp.mjs', import.meta.url)), '--check'], { encoding: 'utf8' });
  assert.equal(r.status, 0, 'Run node tools/stamp.mjs. ' + r.stdout + r.stderr);
});
