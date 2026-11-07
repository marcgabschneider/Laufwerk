// Checks the FIT workout encoder against Garmin's official FIT SDK decoder.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Decoder, Stream } from '@garmin/fitsdk';
import E from '../runengine.js';

test('FIT workout decodes with the Garmin FIT SDK', () => {
  const zones = E.computeZones({}, { cs: 4.3, dPrime: 200 }, 60, null);
  const day = { title: 'Schwelle', dsl: 'WU 15min Z2; 4x(8min Z4, 2min Z1); CD 10min Z1' };
  const bytes = E.encodeFitWorkout(day, zones, 250, { name: day.title });
  const dec = new Decoder(Stream.fromByteArray(Array.from(bytes)));
  assert.ok(dec.isFIT());
  assert.ok(dec.checkIntegrity());
  const { messages, errors } = dec.read();
  assert.equal(errors.length, 0);
  assert.equal(messages.workoutMesgs.length, 1);
  assert.ok(messages.workoutStepMesgs.length >= 4);
});
