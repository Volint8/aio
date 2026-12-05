import { describe, expect, it } from 'vitest';
import { cyclesOf, keyResultValue } from './goalsModel';

const goal = (start: string, status = 'OPEN') => ({ id: start, title: 'G', scope: 'Personal', progressPct: 0, taskCount: 0, verifiedCount: 0, evidenceCount: 0, keyResults: [], status, periodStart: `${start}-02-01T00:00:00Z` });
const kr = (over = {}) => ({ id: 'k', title: 'K', progressPct: 0, taskCount: 0, verifiedCount: 0, actualValue: 0, targetValue: null, metricUnit: null, ...over });

describe('goals', () => {
  it('cycles newest first, defaulting to the newest open one', () => {
    expect(cyclesOf([goal('2025', 'COMPLETED'), goal('2026'), goal('2027', 'COMPLETED')])).toEqual({ cycles: ['2027', '2026', '2025'], current: '2026' });
    expect(cyclesOf([])).toEqual({ cycles: [], current: null });
  });
  it('describes key results', () => {
    expect(keyResultValue(kr())).toBe('Not started');
    expect(keyResultValue(kr({ taskCount: 3, verifiedCount: 1 }))).toBe('1 of 3 tasks verified');
    expect(keyResultValue(kr({ targetValue: 5, actualValue: 7, metricUnit: 'days', verifiedCount: 2 }))).toBe('Now 7 days · target 5');
    expect(keyResultValue(kr({ targetValue: 8 }))).toBe('Not started');
    expect(keyResultValue(kr({ targetValue: 3, actualValue: 1, metricUnit: 'days', verifiedCount: 1 }))).toBe('Now 1 day · target 3');
  });
});
