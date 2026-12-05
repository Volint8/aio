import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanRatings, cleanReflection, isCycle, missingForSubmit } from './selfReview.logic';

const goals = new Set(['g1', 'g2']);

test('ratings: only known goals, valid ratings, once each', () => {
  const out = cleanRatings([
    { goalId: 'g1', rating: 'STRONG', achieved: '  Did it  ', evidenceIds: ['a', 3] },
    { goalId: 'g1', rating: 'BELOW' },
    { goalId: 'g9', rating: 'STRONG' },
    { goalId: 'g2', rating: 'AMAZING' },
    null,
  ], goals);
  assert.equal(out.length, 2);
  assert.deepEqual(out[0], { goalId: 'g1', goalTitle: '', rating: 'STRONG', achieved: 'Did it', blockers: '', evidenceIds: ['a'] });
  assert.equal(out[1].rating, null);
  assert.deepEqual(cleanRatings('nope', goals), []);
});

test('submit needs every goal rated and explained, and the reflection', () => {
  const reflection = cleanReflection({ proudOf: 'Shipped onboarding' });
  const ratings = cleanRatings([{ goalId: 'g1', rating: 'STRONG', achieved: 'x' }, { goalId: 'g2', rating: 'MEETS' }], goals);
  assert.deepEqual(missingForSubmit(['g1', 'g2'], ratings, reflection), ['Say what you achieved on 1 goal.']);
  assert.deepEqual(missingForSubmit(['g1', 'g2'], [], cleanReflection({})), ['Rate 2 more goals.', 'Answer “What are you most proud of?”']);
  ratings[1].achieved = 'y';
  assert.deepEqual(missingForSubmit(['g1', 'g2'], ratings, reflection), []);
});

test('cycle is a year', () => {
  assert.ok(isCycle('2026'));
  assert.ok(!isCycle('26'));
  assert.ok(!isCycle(2026));
});
