import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cardOf, invoiceOf } from './payment.logic';

test('cardOf: keeps only brand, last four, expiry and bank', () => {
  const card = cardOf({ authorization: { card_type: 'visa ', last4: '4081', exp_month: '12', exp_year: '2030', bank: 'TEST BANK', bin: '408408', signature: 'SIG', authorization_code: 'AUTH_x' } });
  assert.deepEqual(card, { brand: 'Visa', last4: '4081', expMonth: '12', expYear: '2030', bank: 'TEST BANK' });
});

test('cardOf: nothing for payments without a card', () => {
  assert.equal(cardOf({ authorization: { channel: 'bank_transfer' } }), null);
  assert.equal(cardOf(null), null);
  assert.equal(cardOf({ authorization: { last4: 'abcd' } }), null);
});

test('invoiceOf: kobo to naira, the plan bought and the card used', () => {
  const inv = invoiceOf({
    id: 'p', amount: 1000000, currency: 'NGN', status: 'success', paidAt: new Date('2026-11-01T09:00:00Z'), createdAt: new Date('2026-11-01T08:59:00Z'),
    metadata: { userCount: 100, billingPeriod: 'monthly', verificationData: { authorization: { card_type: 'mastercard', last4: '1234' } }, paystackCustomerId: 'secret' },
  });
  assert.equal(inv.amount, 10000);
  assert.equal(inv.userCount, 100);
  assert.equal(inv.billingPeriod, 'monthly');
  assert.equal(inv.card?.last4, '1234');
  assert.equal((inv as unknown as Record<string, unknown>).metadata, undefined);
});
