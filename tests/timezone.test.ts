import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isValidTimezone,
  getLocalDateAndHour,
  getLocalDayBoundsUTC,
} from '../src/utils/timezone';

test('isValidTimezone validates real IANA timezones and rejects invalid strings', () => {
  assert.equal(isValidTimezone('Africa/Kigali'), true);
  assert.equal(isValidTimezone('UTC'), true);
  assert.equal(isValidTimezone('Not/A_Timezone'), false);
});

test('getLocalDateAndHour computes Africa/Kigali (UTC+2) date and time accurately', () => {
  const ref = new Date('2026-08-10T05:30:00.000Z');
  const local = getLocalDateAndHour('Africa/Kigali', ref);

  assert.equal(local.date, '2026-08-10');
  assert.equal(local.hour, 7);
  assert.equal(local.minute, 30);
  assert.equal(local.hhmm, '07:30');
});

test('getLocalDayBoundsUTC returns exact 24h UTC window for Africa/Kigali (UTC+2)', () => {
  const ref = new Date('2026-08-10T12:00:00.000Z');
  const bounds = getLocalDayBoundsUTC('Africa/Kigali', ref);

  assert.equal(bounds.startUTC, '2026-08-09T22:00:00.000Z');
  assert.equal(bounds.endUTC, '2026-08-10T21:59:59.999Z');
});
