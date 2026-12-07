import { test } from 'node:test';
import assert from 'node:assert/strict';
import { batchState, STALLED_AFTER_MS } from './appraisalBatch.logic';

test('batchState: writing until it stalls, failed when it failed, otherwise ready', () => {
  const now = new Date('2026-12-06T12:00:00Z');
  assert.equal(batchState('GENERATING', new Date(now.getTime() - 60_000), now), 'writing');
  assert.equal(batchState('GENERATING', new Date(now.getTime() - STALLED_AFTER_MS - 1), now), 'failed');
  assert.equal(batchState('FAILED', now, now), 'failed');
  assert.equal(batchState('GENERATED', now, now), 'ready');
});
