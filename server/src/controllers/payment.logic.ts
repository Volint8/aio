/** Pure helpers for payments: the card a payment used, and an invoice line an admin can see. */

export type CardSummary = { brand: string; last4: string; expMonth: string | null; expYear: string | null; bank: string | null };

const text = (value: unknown, max = 40): string | null => {
  if (typeof value !== 'string' && typeof value !== 'number') return null;
  const s = String(value).trim();
  return s ? s.slice(0, max) : null;
};

/**
 * The card from Paystack's verification or charge data: brand, last four digits, expiry and bank. Nothing else is
 * kept. Returns null for payments that didn't use a card (bank transfer, USSD).
 */
export function cardOf(data: unknown): CardSummary | null {
  const auth = (data as { authorization?: Record<string, unknown> } | null)?.authorization;
  if (!auth || typeof auth !== 'object') return null;
  const last4 = text(auth.last4, 4);
  if (!last4 || !/^\d{4}$/.test(last4)) return null;
  const brand = text(auth.card_type || auth.brand, 20);
  return {
    brand: brand ? brand.trim().replace(/^\w/, (c) => c.toUpperCase()) : 'Card',
    last4,
    expMonth: text(auth.exp_month, 2),
    expYear: text(auth.exp_year, 4),
    bank: text(auth.bank, 60),
  };
}

type PaymentRow = {
  id: string; amount: number; currency: string; status: string; paidAt: Date | null; createdAt: Date; metadata: unknown;
};

export type Invoice = {
  id: string; amount: number; currency: string; status: string; paidAt: string | null; createdAt: string;
  userCount: number | null; billingPeriod: 'monthly' | 'yearly' | null; card: CardSummary | null;
};

/** A payment as an invoice line: the amount in naira (stored in kobo), the plan it bought and the card used. */
export function invoiceOf(p: PaymentRow): Invoice {
  const meta = (p.metadata && typeof p.metadata === 'object' ? p.metadata : {}) as Record<string, unknown>;
  const users = Number(meta.userCount);
  const period = meta.billingPeriod === 'yearly' ? 'yearly' : meta.billingPeriod === 'monthly' ? 'monthly' : null;
  const card = (meta.card as CardSummary | undefined) || cardOf(meta.verificationData);
  return {
    id: p.id,
    amount: Math.round(p.amount) / 100,
    currency: p.currency || 'NGN',
    status: p.status,
    paidAt: p.paidAt ? p.paidAt.toISOString() : null,
    createdAt: p.createdAt.toISOString(),
    userCount: Number.isFinite(users) && users > 0 ? users : null,
    billingPeriod: period,
    card: card && typeof card.last4 === 'string' ? card : null,
  };
}
