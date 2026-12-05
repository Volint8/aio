import { describe, expect, it } from 'vitest';
import { addDays, dayLabel, defaultPlanDay, mondayOf, nextWeekDay, planWeekOf, weekEndOf, weekdayIndex, workDays } from './week';

describe('week helpers', () => {
  it('finds Monday and the work days', () => {
    expect(mondayOf('2026-12-07')).toBe('2026-12-07'); // Monday
    expect(mondayOf('2026-12-11')).toBe('2026-12-07'); // Friday
    expect(mondayOf('2026-12-13')).toBe('2026-12-07'); // Sunday
    expect(workDays('2026-12-09')).toEqual(['2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11']);
    expect(weekEndOf('2026-12-09')).toBe('2026-12-13');
    expect(weekdayIndex('2026-12-13')).toBe(6);
  });

  it('crosses months and years', () => {
    expect(addDays('2026-12-30', 3)).toBe('2027-01-02');
    expect(mondayOf('2027-01-01')).toBe('2026-12-28');
  });

  it('plans this week on weekdays and next week at the weekend', () => {
    expect(planWeekOf('2026-12-07')).toBe('2026-12-07');
    expect(planWeekOf('2026-12-12')).toBe('2026-12-14');
    expect(defaultPlanDay('2026-12-09')).toBe('2026-12-09');
    expect(defaultPlanDay('2026-12-13')).toBe('2026-12-14');
  });

  it('moves work to the same weekday next week', () => {
    expect(nextWeekDay('2026-12-09', '2026-12-11')).toBe('2026-12-16'); // Wed → next Wed
    expect(nextWeekDay('2026-12-01', '2026-12-11')).toBe('2026-12-15'); // overdue Tue → next Tue
    expect(nextWeekDay('2026-12-12', '2026-12-11')).toBe('2026-12-18'); // Saturday → next Friday
    expect(nextWeekDay(null, '2026-12-11')).toBe('2026-12-18');
  });

  it('labels days', () => {
    expect(dayLabel('2026-12-11')).toBe('Fri 11 Dec');
  });
});
