import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FREE_SEATS, seatCapOf, seatsFullForAdmin, seatsFullForInvitee, seatsLeft } from './seats.logic';

const now = new Date('2026-12-06T12:00:00Z');

test('seatCapOf: free plan unless a paid plan or trial is live', () => {
  assert.equal(seatCapOf(null, now), FREE_SEATS);
  assert.equal(seatCapOf({ status: 'active', userCount: 100, endDate: null }, now), 100);
  assert.equal(seatCapOf({ status: 'trial', userCount: 250, endDate: new Date('2027-01-01') }, now), 250);
  assert.equal(seatCapOf({ status: 'active', userCount: 100, endDate: new Date('2026-12-01') }, now), FREE_SEATS);
  assert.equal(seatCapOf({ status: 'cancelled', userCount: 100, endDate: null }, now), FREE_SEATS);
  assert.equal(seatCapOf({ status: 'active', userCount: 5, endDate: null }, now), FREE_SEATS);
});

test('seatsLeft: waiting invites take seats too, and it never goes below zero', () => {
  assert.equal(seatsLeft({ cap: 10, members: 7, pendingInvites: 2 }), 1);
  assert.equal(seatsLeft({ cap: 10, members: 12, pendingInvites: 0 }), 0);
});

test('the messages say how full it is and what to do', () => {
  assert.equal(
    seatsFullForAdmin({ cap: 10, members: 9, pendingInvites: 1 }),
    'Your plan is full: 9 people and 1 invite waiting on 10 seats. Upgrade on the Subscription page to add more people.',
  );
  assert.match(seatsFullForAdmin({ cap: 10, members: 7, pendingInvites: 0 }, 5), /There's room for 3 more\./);
  assert.match(seatsFullForInvitee('Volint'), /^Volint’s Apraizal plan is full/);
});
