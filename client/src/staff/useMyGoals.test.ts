import { describe, expect, it } from 'vitest';
import { outsideGoalPeriod, pickMyKeyResults } from './useMyGoals';

const okrs = [
  { title: 'Faster onboarding', status: 'OPEN', periodStart: '2026-01-01T00:00:00Z', periodEnd: '2027-01-31T00:00:00Z', keyResults: [
    { id: 'kr1', title: 'Cut to 5 days', assignedUserId: 'me' },
    { id: 'kr2', title: 'Someone else', assignedUserId: 'ife' },
    { id: 'kr3', title: 'Shared', assignedUserId: 'ife', ownerIds: ['ife', 'me'] },
  ] },
  { title: 'Closed', status: 'CLOSED', keyResults: [{ id: 'kr4', title: 'x', assignedUserId: 'me' }] },
  { title: 'Ended', status: 'OPEN', periodEnd: '2026-06-30T00:00:00Z', keyResults: [{ id: 'kr5', title: 'y', assignedUserId: 'me' }] },
];

describe('pickMyKeyResults', () => {
  it('keeps my key results in open, current goals', () => {
    expect(pickMyKeyResults(okrs, 'me', '2026-12-07').map((k) => k.id)).toEqual(['kr1', 'kr3']);
  });
});

describe('outsideGoalPeriod', () => {
  const kr = { id: 'kr1', title: 't', goal: 'Faster onboarding', start: '2026-01-01', end: '2027-01-31' };
  it('allows days inside the goal and refuses days outside', () => {
    expect(outsideGoalPeriod(kr, '2026-12-09')).toBeNull();
    expect(outsideGoalPeriod(kr, '2027-02-01')).toBe('“Faster onboarding” ends before that day.');
    expect(outsideGoalPeriod(kr, '2025-12-31')).toBe('“Faster onboarding” starts later than that day.');
    expect(outsideGoalPeriod(undefined, '2027-02-01')).toBeNull();
  });
});
