import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isValidTimeZone, localDayKey, weekKeyOf, zonedParts } from './time.utils';

test('isValidTimeZone accepts IANA zones and refuses junk', () => {
  assert.equal(isValidTimeZone('Africa/Lagos'), true);
  assert.equal(isValidTimeZone('America/New_York'), true);
  assert.equal(isValidTimeZone('Mars/Base'), false);
  assert.equal(isValidTimeZone(''), false);
  assert.equal(isValidTimeZone(42), false);
});

test('zonedParts gives the wall clock in the zone', () => {
  // 07:30 UTC on Monday 7 Dec 2026 is 08:30 in Lagos (UTC+1).
  const p = zonedParts(new Date('2026-12-07T07:30:00Z'), 'Africa/Lagos');
  assert.deepEqual(p, { year: 2026, month: 12, day: 7, hour: 8, minute: 30, weekday: 1 });
});

test('zonedParts crosses the date line', () => {
  // 23:00 UTC Sunday is already Monday 12:00 in Auckland (UTC+13 in December).
  const p = zonedParts(new Date('2026-12-06T23:00:00Z'), 'Pacific/Auckland');
  assert.equal(p.weekday, 1);
  assert.equal(p.day, 7);
  assert.equal(p.hour, 12);
});

test('zonedParts falls back to Lagos for an unknown zone', () => {
  const p = zonedParts(new Date('2026-12-07T07:30:00Z'), 'Not/AZone');
  assert.equal(p.hour, 8);
});

test('weekKeyOf returns the Monday of the local week', () => {
  assert.equal(weekKeyOf(new Date('2026-12-07T07:30:00Z'), 'Africa/Lagos'), '2026-12-07'); // Monday
  assert.equal(weekKeyOf(new Date('2026-12-11T15:30:00Z'), 'Africa/Lagos'), '2026-12-07'); // Friday
  assert.equal(weekKeyOf(new Date('2026-12-13T22:00:00Z'), 'Africa/Lagos'), '2026-12-07'); // Sunday 23:00
  assert.equal(weekKeyOf(new Date('2026-12-13T23:30:00Z'), 'Africa/Lagos'), '2026-12-14'); // Monday 00:30
  assert.equal(weekKeyOf(new Date('2027-01-01T12:00:00Z'), 'Africa/Lagos'), '2026-12-28'); // across a year
});

test('localDayKey uses the zone date', () => {
  assert.equal(localDayKey(new Date('2026-12-06T23:30:00Z'), 'Africa/Lagos'), '2026-12-07');
  assert.equal(localDayKey(new Date('2026-12-06T23:30:00Z'), 'UTC'), '2026-12-06');
});
