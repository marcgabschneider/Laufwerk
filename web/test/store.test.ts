import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';

test('each user reads only their own documents; no context throws', async () => {
  process.env.LAUFWERK_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'lw-'));
  const { runAs, setDoc, getDoc, vaultPath } = await import('../lib/store');
  await runAs('anna', async () => setDoc('profile', { profile: { maxHR: 190 } }));
  await runAs('ben', async () => setDoc('profile', { profile: { maxHR: 201 } }));
  assert.equal(runAs('anna', () => getDoc('profile').profile.maxHR), 190);
  assert.equal(runAs('ben', () => getDoc('profile').profile.maxHR), 201);
  assert.match(runAs('ben', () => vaultPath()), /users[/\\]ben$/);
  assert.throws(() => getDoc('profile'), /Kein Nutzerkontext/);
});
