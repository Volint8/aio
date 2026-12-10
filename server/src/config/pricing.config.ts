export interface Tier {
  users: number;
  prices: {
    NGN: {
      monthly: number;
      yearly: number;
    };
  };
}

/**
 * Priced by the size of the organisation, one monthly price per organisation (amounts in kobo):
 * free with fewer than 10 staff, ₦50,000 for 10 to 99, ₦150,000 for 100 to 249. From 250 staff the price is agreed
 * with us, so there is no tier to buy here. `users` is the seat limit the tier buys. Yearly is twelve months' price,
 * kept only so a yearly payment can still be read; new payments are monthly.
 */
export const PRICING_TIERS: Tier[] = [
  { users: 9, prices: { NGN: { monthly: 0, yearly: 0 } } },               // Free: fewer than 10 staff
  { users: 99, prices: { NGN: { monthly: 5000000, yearly: 60000000 } } },  // 10 to 99 staff: ₦50,000/month
  { users: 249, prices: { NGN: { monthly: 15000000, yearly: 180000000 } } }, // 100 to 249 staff: ₦150,000/month
];

export const TRIAL_PERIOD_DAYS = 30;

export const getTierByUserCount = (userCount: number): Tier | undefined => {
  return PRICING_TIERS.find(tier => tier.users === userCount);
};

export const getPriceForTier = (tier: Tier, period: 'monthly' | 'yearly'): number => {
  return tier.prices.NGN[period];
};
