import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PRICING_TIERS, getPriceForTier, getTierByUserCount } from './pricing.config';
import { FREE_SEATS } from '../services/seats.logic';

test('the plans are the published ones: free under 10 staff, ₦50,000 for 10 to 99, ₦150,000 for 100 to 249', () => {
  assert.deepEqual(PRICING_TIERS.map((t) => [t.users, t.prices.NGN.monthly / 100]), [[9, 0], [99, 50000], [249, 150000]]);
  assert.equal(PRICING_TIERS[0].users, FREE_SEATS);
});

test('only the published sizes can be bought; 250 or more is agreed with us', () => {
  assert.equal(getPriceForTier(getTierByUserCount(99)!, 'monthly'), 5000000);
  assert.equal(getTierByUserCount(100), undefined);
  assert.equal(getTierByUserCount(250), undefined);
});
