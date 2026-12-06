import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyPatch, choiceFor, isQuiet, prefsView, readPrefs, wants } from './notifyPrefs.logic';

test('defaults follow the design, and own choices win', () => {
  const prefs = readPrefs({});
  assert.equal(wants(prefs, 'assigned', 'email'), true);
  assert.equal(wants(prefs, 'verified', 'email'), false);
  assert.equal(wants(prefs, 'billing', 'push'), false);
  const next = applyPatch(prefs, { push: { verified: false } });
  assert.ok(!('error' in next));
  assert.equal(wants(next as ReturnType<typeof readPrefs>, 'verified', 'push'), false);
});

test('events without a choice always push and never email', () => {
  const prefs = readPrefs({});
  assert.equal(wants(prefs, null, 'push'), true);
  assert.equal(wants(prefs, null, 'email'), false);
});

test('the same event reads differently by role', () => {
  assert.equal(choiceFor('submitted', 'TEAM_LEAD'), 'submitted');
  assert.equal(choiceFor('submitted', 'ADMIN'), 'leadsubmitted');
  assert.equal(choiceFor('selfreview', 'ADMIN'), 'appraisal');
  assert.equal(choiceFor('okrcomment', 'MEMBER'), 'comments');
  assert.equal(choiceFor('nonsense', 'MEMBER'), null);
});

test('quiet hours across midnight and at weekends', () => {
  const q = readPrefs({}).quiet;
  assert.equal(isQuiet(q, { weekday: 2, hour: 21, minute: 0 }), true);
  assert.equal(isQuiet(q, { weekday: 2, hour: 6, minute: 59 }), true);
  assert.equal(isQuiet(q, { weekday: 2, hour: 12, minute: 0 }), false);
  assert.equal(isQuiet(q, { weekday: 6, hour: 12, minute: 0 }), true);
  assert.equal(isQuiet({ ...q, on: false }, { weekday: 6, hour: 23, minute: 0 }), false);
});

test('refuses bad changes', () => {
  const prefs = readPrefs({});
  assert.ok('error' in applyPatch(prefs, { push: { made_up: true } }));
  assert.ok('error' in applyPatch(prefs, { quiet: { from: '25:00' } }));
  assert.ok('error' in applyPatch(prefs, { digest: 'yes' }));
});

test('the screen lists the role’s choices', () => {
  assert.equal(prefsView(readPrefs({}), 'MEMBER').items.length, 6);
  assert.equal(prefsView(readPrefs({}), 'TEAM_LEAD').items.length, 11);
  assert.equal(prefsView(readPrefs({}), 'ADMIN').items.length, 5);
});
