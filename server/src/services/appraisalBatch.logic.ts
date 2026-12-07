/** Where a detailed report stands while it is written in the background. */
export type BatchState = 'writing' | 'failed' | 'ready';

/** Writing one person takes up to a couple of minutes; this long with no progress means the server stopped mid-way. */
export const STALLED_AFTER_MS = 10 * 60 * 1000;

export const batchState = (status: string, lastProgressAt: Date, now: Date): BatchState => {
  if (status === 'FAILED') return 'failed';
  if (status === 'GENERATING') return now.getTime() - lastProgressAt.getTime() > STALLED_AFTER_MS ? 'failed' : 'writing';
  return 'ready';
};
