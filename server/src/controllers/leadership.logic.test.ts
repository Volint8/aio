import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  canManagePerson, goalPeriod, ledTeamIds, parseCheckIn, parseComment, parseCycle, parseNewKeyResult, parseSignOff,
} from './leadership.logic';

const lead = { userId: 'lead', role: 'TEAM_LEAD', ledTeamIds: ['ops'] };
const admin = { userId: 'boss', role: 'ADMIN', ledTeamIds: [] };

test('ledTeamIds: only teams where the person is the named lead', () => {
  assert.deepEqual(ledTeamIds([{ id: 'ops', leadUserId: 'lead' }, { id: 'growth', leadUserId: 'kemi' }, { id: 'x', leadUserId: null }], 'lead'), ['ops']);
});

test('canManagePerson: a lead looks after members of the teams they lead', () => {
  assert.equal(canManagePerson(lead, { userId: 'tolu', role: 'MEMBER', teamIds: ['ops'] }), true);
  assert.equal(canManagePerson(lead, { userId: 'dayo', role: 'MEMBER', teamIds: ['growth'] }), false);
  assert.equal(canManagePerson(lead, { userId: 'kemi', role: 'TEAM_LEAD', teamIds: ['ops'] }), false);
  assert.equal(canManagePerson(lead, { userId: 'lead', role: 'TEAM_LEAD', teamIds: ['ops'] }), false);
});

test('canManagePerson: an admin looks after everyone but admins; members look after nobody', () => {
  assert.equal(canManagePerson(admin, { userId: 'kemi', role: 'TEAM_LEAD', teamIds: [] }), true);
  assert.equal(canManagePerson(admin, { userId: 'tolu', role: 'MEMBER', teamIds: [] }), true);
  assert.equal(canManagePerson(admin, { userId: 'other', role: 'ADMIN', teamIds: [] }), false);
  assert.equal(canManagePerson({ userId: 'tolu', role: 'MEMBER', ledTeamIds: [] }, { userId: 'ifeoma', role: 'MEMBER', teamIds: ['ops'] }), false);
  assert.equal(canManagePerson(admin, null), false);
});

test('parseCycle: dates in order, reviews due inside the cycle', () => {
  const ok = parseCycle({ cycleStart: '2026-01-01', cycleEnd: '2026-12-31', reviewDue: '2026-12-15' });
  assert.ok('cycle' in ok);
  assert.equal(ok.cycle.cycleEnd?.toISOString().slice(0, 10), '2026-12-31');
  assert.deepEqual(parseCycle({ cycleStart: '2026-12-31', cycleEnd: '2026-01-01' }), { error: 'The cycle has to start before it ends.' });
  assert.deepEqual(parseCycle({ cycleStart: '2026-01-01' }), { error: 'Use dates like 2026-01-31.' });
  assert.deepEqual(parseCycle({ cycleStart: '', cycleEnd: '2026-02-01' }), { error: 'The cycle needs a start and an end date.' });
  assert.deepEqual(parseCycle({ cycleStart: '2026-01-01', cycleEnd: '2026-06-30', reviewDue: '2026-07-10' }), { error: 'Self-reviews have to be due within the cycle.' });
  assert.deepEqual(parseCycle({ cycleStart: '01/01/2026', cycleEnd: '2026-06-30' }), { error: 'Use dates like 2026-01-31.' });
});

test('goalPeriod: the organisation cycle, or else the calendar year', () => {
  const start = new Date('2026-04-01T00:00:00Z');
  const end = new Date('2027-03-31T00:00:00Z');
  assert.deepEqual(goalPeriod({ cycleStart: start, cycleEnd: end }, new Date()), { periodStart: start, periodEnd: end });
  const year = goalPeriod({ cycleStart: null, cycleEnd: null }, new Date('2026-12-05T10:00:00Z'));
  assert.equal(year.periodStart.toISOString(), '2026-01-01T00:00:00.000Z');
  assert.equal(year.periodEnd.toISOString().slice(0, 10), '2026-12-31');
});

test('parseNewKeyResult: needs a person, an objective and a key result', () => {
  assert.deepEqual(parseNewKeyResult({ objective: 'Look after clients', title: 'Reply within 24h' }), { error: 'Choose who the OKR is for.' });
  assert.deepEqual(parseNewKeyResult({ assignedUserId: 'u', title: 'Reply within 24h' }), { error: 'Add an objective.' });
  assert.deepEqual(parseNewKeyResult({ assignedUserId: 'u', objective: 'Look after clients', title: '  ' }), { error: 'Add a key result so progress can be measured.' });
  assert.deepEqual(parseNewKeyResult({ assignedUserId: 'u', objective: ' Look after clients ', title: 'Reply within 24h', okrId: '', baseline: ' 3 days ' }), {
    value: { okrId: null, objective: 'Look after clients', title: 'Reply within 24h', baseline: '3 days', assignedUserId: 'u' },
  });
});

test('parseComment: trimmed, not empty', () => {
  assert.deepEqual(parseComment({ text: '  Add a date?  ' }), { text: 'Add a date?' });
  assert.deepEqual(parseComment({ text: ' ' }), { error: 'Write a comment first.' });
  assert.deepEqual(parseComment({}), { error: 'Write a comment first.' });
});

test('parseSignOff: subject, cycle and summary required; figures cleaned', () => {
  assert.deepEqual(parseSignOff({ subjectType: 'BOSS', subjectId: 'x', cycle: '2026', summary: 's' }), { error: 'Choose whose appraisal to sign off.' });
  assert.deepEqual(parseSignOff({ subjectType: 'TEAM', subjectId: 'x', cycle: 'last year', summary: 's' }), { error: 'The cycle must look like 2026 or 2026/27.' });
  assert.deepEqual(parseSignOff({ subjectType: 'TEAM', subjectId: 'x', cycle: '2026', summary: ' ' }), { error: 'The appraisal has no summary to sign off.' });
  const ok = parseSignOff({
    subjectType: 'INDIVIDUAL', subjectId: 'tolu', cycle: '2026/27', summary: 'Good year',
    metrics: [{ label: 'Verified tasks', value: '12' }, { label: '', value: '1' }, 'junk'], verifiedTasks: '12', okrProgress: 140,
  });
  assert.ok('value' in ok);
  assert.deepEqual(ok.value.metrics, [{ label: 'Verified tasks', value: '12' }]);
  assert.equal(ok.value.verifiedTasks, 12);
  assert.equal(ok.value.okrProgress, 100);
  const none = parseSignOff({ subjectType: 'TEAM', subjectId: 't', cycle: '2026', summary: 'x', okrProgress: null });
  assert.ok('value' in none && none.value.okrProgress === null);
});

test('parseCheckIn: a whole number from 0 to 100', () => {
  assert.deepEqual(parseCheckIn({ progressPct: 42.4 }), { progressPct: 42 });
  assert.deepEqual(parseCheckIn({ progressPct: 130 }), { progressPct: 100 });
  assert.deepEqual(parseCheckIn({ progressPct: -5 }), { progressPct: 0 });
  assert.ok('error' in parseCheckIn({}));
  assert.ok('error' in parseCheckIn({ progressPct: 'lots' }));
});
