/** Calendar-week helpers for the Monday plan and Friday wrap-up. Days are YYYY-MM-DD strings. */

const parse = (day: string) => new Date(Date.UTC(+day.slice(0, 4), +day.slice(5, 7) - 1, +day.slice(8, 10)));
const format = (date: Date) => date.toISOString().slice(0, 10);

export const addDays = (day: string, days: number) => {
  const date = parse(day);
  date.setUTCDate(date.getUTCDate() + days);
  return format(date);
};

/** 0 = Monday … 6 = Sunday. */
export const weekdayIndex = (day: string) => (parse(day).getUTCDay() + 6) % 7;

export const mondayOf = (day: string) => addDays(day, -weekdayIndex(day));

/** Monday to Friday of the week that holds `day`. */
export const workDays = (day: string) => {
  const monday = mondayOf(day);
  return [0, 1, 2, 3, 4].map((offset) => addDays(monday, offset));
};

/** The last day of the week (Sunday). */
export const weekEndOf = (day: string) => addDays(mondayOf(day), 6);

/**
 * The day new or carried-over work lands on when someone doesn't pick one:
 * today on a weekday, otherwise next Monday.
 */
export const defaultPlanDay = (today: string) => (weekdayIndex(today) <= 4 ? today : addDays(mondayOf(today), 7));

/** The plan covers this week on weekdays; at the weekend people plan the coming week. */
export const planWeekOf = (today: string) => (weekdayIndex(today) <= 4 ? mondayOf(today) : addDays(mondayOf(today), 7));

/** "Move to next week": the same weekday next week, never earlier than next Monday. */
export const nextWeekDay = (due: string | null, today: string) => {
  const nextMonday = addDays(mondayOf(today), 7);
  if (!due) return addDays(nextMonday, 4); // Friday next week
  const sameDay = addDays(nextMonday, Math.min(weekdayIndex(due), 4));
  return sameDay;
};

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export const dayName = (day: string) => DAYS[weekdayIndex(day)];
export const dayLabel = (day: string) => `${dayName(day)} ${parse(day).getUTCDate()} ${MONTHS[parse(day).getUTCMonth()]}`;
export const dateLabel = (day: string) => `${parse(day).getUTCDate()} ${MONTHS[parse(day).getUTCMonth()]}`;
