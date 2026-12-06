/** Ordering and layout decisions for the appraisal PDFs, kept apart from the drawing so they can be tested. */

type NamedReport = {
  subjectName?: string | null;
  subjectUser?: { name?: string | null; email?: string | null } | null;
  reportSections?: unknown;
};

/** The name a report is about, as the PDF and the reports list both show it. */
export const reportSubjectName = (report: NamedReport): string => {
  const header = (report.reportSections as { header?: { name?: string } } | null | undefined)?.header;
  return (header?.name || report.subjectName || report.subjectUser?.name || report.subjectUser?.email || 'Organisation').trim();
};

/** People in alphabetical order, so the PDF's pages follow the names listed on the reports page. */
export const inNameOrder = <T extends NamedReport>(reports: T[]): T[] =>
  [...reports].sort((a, b) => reportSubjectName(a).localeCompare(reportSubjectName(b), 'en', { sensitivity: 'base' }));

/** Rows that fit on one contents page. */
export const CONTENTS_ROWS_PER_PAGE = 26;

/** How many pages the contents of a combined PDF takes. */
export const contentsPageCount = (people: number) => Math.max(1, Math.ceil(people / CONTENTS_ROWS_PER_PAGE));

/** The number in the score badge: short enough to fit the circle, or a dash when there's no score. */
export const badgeScore = (value: unknown): string => {
  if (value === null || value === undefined || value === '') return '—';
  const numeric = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(numeric)) return '—';
  return Number.isInteger(numeric) ? `${numeric}` : `${Math.round(numeric * 10) / 10}`;
};
