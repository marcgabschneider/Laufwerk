import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';
import './tmpdata';

import './fakeuv'; // must load before lib/garmin (reads UV_BIN at import)
import * as S from '../lib/store';
import * as A from '../lib/auth';
import { garminConnect, garminMfa, garminConnected } from '../lib/garmin';

test('Garmin connect: credentials + 2FA code, own token folder per user, wrong data rejected', async () => {
  A.register('chef@example.de', 'langes-passwort-1'); // operator
  const ben = A.register('ben@example.de', 'langes-passwort-2');
  await S.runAs(ben.id, async () => {
    assert.equal(garminConnected(), false);
    await assert.rejects(garminConnect('ben@garmin.de', 'falsch'), /Login fehlgeschlagen/);
    assert.deepEqual(await garminConnect('ben@garmin.de', 'geheim'), { mfa: true });
    await assert.rejects(garminMfa('000000'), /Code falsch/);
    await assert.rejects(garminMfa('123456'), /Keine offene/); // process ended after the wrong code
    assert.deepEqual(await garminConnect('ben@garmin.de', 'geheim'), { mfa: true });
    assert.deepEqual(await garminMfa('123456'), {});
    assert.equal(garminConnected(), true);
    assert.ok(fs.existsSync(S.vaultPath('.laufwerk', 'garmin', '.tokens', 't')));
  });
  S.runAs(A.accounts()[0].id, () => assert.equal(garminConnected(), true)); // operator: default setup
  const anna = A.register('anna@example.de', 'langes-passwort-3');
  S.runAs(anna.id, () => assert.equal(garminConnected(), false)); // never inherits another user's connection
});
