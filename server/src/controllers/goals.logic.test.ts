import { test } from 'node:test';
import assert from 'node:assert/strict';
import { scoreGoal, scoreKeyResult } from './goals.logic';

const t = (id: string, approvalStatus: string, actualValue = 0, attachments = 0, status = 'DONE') => ({ id, approvalStatus, status, actualValue, attachments });

test('a target counts verified values only', () => {
  const r = scoreKeyResult({ id: 'k', title: 'Modules', metricUnit: 'modules', targetValue: 8, weight: 1, tasks: [t('a', 'APPROVED', 2), t('b', 'PENDING', 3, 0, 'IN_REVIEW')] });
  assert.equal(r.progressPct, 25);
  assert.equal(r.actualValue, 2);
  assert.equal(r.taskCount, 2);
  assert.equal(r.verifiedCount, 1);
});

test('without recorded values, verified tasks over linked tasks', () => {
  const r = scoreKeyResult({ id: 'k', title: 'x', metricUnit: null, targetValue: 5, weight: 1, tasks: [t('a', 'APPROVED'), t('b', 'NOT_SUBMITTED', 0, 0, 'IN_PROGRESS'), t('c', 'APPROVED'), t('d', 'PENDING', 0, 0, 'IN_REVIEW')] });
  assert.equal(r.progressPct, 50);
});

test('caps at 100, ignores cancelled work, and is 0 with no tasks', () => {
  assert.equal(scoreKeyResult({ id: 'k', title: 'x', metricUnit: null, targetValue: 2, weight: 1, tasks: [t('a', 'APPROVED', 5)] }).progressPct, 100);
  assert.equal(scoreKeyResult({ id: 'k', title: 'x', metricUnit: null, targetValue: null, weight: 1, tasks: [t('a', 'APPROVED'), t('b', 'NOT_SUBMITTED', 0, 0, 'CANCELLED')] }).progressPct, 100);
  assert.equal(scoreKeyResult({ id: 'k', title: 'x', metricUnit: null, targetValue: 3, weight: 1, tasks: [] }).progressPct, 0);
});

test('goal is the weighted average and counts each task once', () => {
  const shared = t('s', 'APPROVED', 0, 2);
  const g = scoreGoal([
    { id: 'k1', title: 'a', metricUnit: null, targetValue: null, weight: 3, tasks: [shared] }, // 100
    { id: 'k2', title: 'b', metricUnit: null, targetValue: null, weight: 1, tasks: [shared, t('x', 'NOT_SUBMITTED', 0, 1, 'IN_PROGRESS')] } // 50
  ]);
  assert.equal(g.progressPct, 88);
  assert.equal(g.taskCount, 2);
  assert.equal(g.verifiedCount, 1);
  assert.equal(g.evidenceCount, 3);
});

test('a check-in sets the figure, clamped to 0-100, and the task counts stay', () => {
  const r = scoreKeyResult({ id: 'k', title: 'x', metricUnit: null, targetValue: null, weight: 1, checkInPct: 70, tasks: [t('a', 'APPROVED'), t('b', 'NOT_SUBMITTED', 0, 0, 'IN_PROGRESS')] });
  assert.equal(r.progressPct, 70);
  assert.equal(r.verifiedCount, 1);
  assert.equal(scoreKeyResult({ id: 'k', title: 'x', metricUnit: null, targetValue: null, weight: 1, checkInPct: 140, tasks: [] }).progressPct, 100);
  assert.equal(scoreKeyResult({ id: 'k', title: 'x', metricUnit: null, targetValue: null, weight: 1, checkInPct: null, tasks: [t('a', 'APPROVED')] }).progressPct, 100);
});
