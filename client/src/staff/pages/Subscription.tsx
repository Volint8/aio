import { useState } from 'react';
import { Navigate } from 'react-router-dom';
import {
  cancelSubscription, getCurrentSubscription, getPaymentHistory, type Invoice, type SubscriptionResponse,
} from '../../services/subscriptionService';
import { initializePayment, redirectToPaystack } from '../../services/paymentService';
import { useStaff } from '../staffContext';
import { errorText } from '../taskApi';
import { dateLabel } from '../week';
import { useLoad } from '../lead/leadApi';
import { peopleOf } from '../lead/leadModel';

/** Plans by team size, in naira. Yearly is twelve months' price. */
const PLANS = [
  { cap: 10, name: 'Up to 10 users', m: 0 },
  { cap: 100, name: 'Up to 100 users', m: 10000 },
  { cap: 250, name: 'Up to 250 users', m: 25000 },
  { cap: 500, name: 'Up to 500 users', m: 55000 },
  { cap: 1000, name: 'Up to 1,000 users', m: 110000 },
];
const naira = (n: number) => `₦${n.toLocaleString('en-NG')}`;
const NONE: SubscriptionResponse = { subscription: null, isActive: false, isTrial: false, isExpired: false, isCancelled: false };
const NO_INVOICES: Invoice[] = [];
const longDate = (iso: string | null | undefined) => (iso ? `${dateLabel(iso.slice(0, 10))} ${iso.slice(0, 4)}` : '');
const fetchInvoices = (orgId: string) => getPaymentHistory(orgId).then((r) => (Array.isArray(r.payments) ? r.payments : []));

/** Subscription (admin): the current plan and seats, the plans, invoices and the card used, paying through Paystack. */
export default function Subscription() {
  const { role, org, toast } = useStaff();
  const admin = role === 'admin';
  const sub = useLoad(admin ? getCurrentSubscription : null, org?.id, NONE);
  const invoices = useLoad(admin ? fetchInvoices : null, org?.id, NO_INVOICES);
  const [period, setPeriod] = useState<'monthly' | 'yearly'>('monthly');
  const [busy, setBusy] = useState<number | null>(null);
  const [confirmFree, setConfirmFree] = useState(false);
  const [error, setError] = useState('');

  if (!admin) return <Navigate to="/home" replace />;
  const s = sub.data.subscription;
  const paid = Boolean(s && (sub.data.isActive || sub.data.isTrial) && !sub.data.isExpired && (s.userCount || 0) > 10);
  const plan = (paid && PLANS.find((p) => p.cap === s?.userCount)) || PLANS[0];
  const seats = peopleOf(org).length;
  const pct = Math.min(100, Math.round((seats / plan.cap) * 100));
  // Past the limit: the smallest paid plan that fits everyone is the one to subscribe to.
  const over = seats > plan.cap;
  const fits = PLANS.find((p) => p.m > 0 && p.cap >= seats) || null;
  const card = invoices.data.find((i) => i.card)?.card || null;

  let planPrice = plan.m === 0 ? 'Free · no card needed' : `${naira(plan.m)} per month · ${naira(plan.m * 12)} a year`;
  if (sub.data.isTrial && s?.trialEndDate) planPrice += ` · trial until ${longDate(s.trialEndDate)}`;
  else if (sub.data.isCancelled && s?.endDate) planPrice += ` · cancelled, ends ${longDate(s.endDate)}`;
  else if (paid && s?.endDate) planPrice += ` · renews ${longDate(s.endDate)}`;

  const choose = async (p: (typeof PLANS)[number]) => {
    if (!org || busy !== null || p.cap === plan.cap) return;
    if (p.cap < seats) {
      toast(`That plan is too small for your ${seats} people.`);
      return;
    }
    if (p.m === 0) {
      setConfirmFree(true);
      return;
    }
    setBusy(p.cap);
    setError('');
    try {
      const res = await initializePayment({ plan: 'standard', billingPeriod: period, currency: 'NGN', userCount: p.cap }, org.id);
      redirectToPaystack(res.authorizationUrl);
    } catch (err) {
      setError(errorText(err, 'We couldn’t start the payment. Try again.'));
      setBusy(null);
    }
  };

  const toFree = async () => {
    if (!org || busy !== null) return;
    setBusy(0);
    try {
      await cancelSubscription(org.id);
      toast(`Plan changed to “Up to 10 users” from ${longDate(s?.endDate) || 'the end of what you’ve paid for'}.`);
      setConfirmFree(false);
      sub.reload();
    } catch (err) {
      setError(errorText(err, 'The plan didn’t change. Try again.'));
    } finally {
      setBusy(null);
    }
  };

  return (
    <>
      <h1 className="sa-serif sa-page-title">Subscription</h1>
      <p className="sa-hint" style={{ marginTop: 4, fontSize: 13 }}>Priced by team size, in Nigerian naira (NGN). Same plans as on apraizal.net.</p>

      {sub.loaded && over && (
        <section className="sa-over-alert" role="alert" aria-labelledby="over-h">
          <div style={{ flex: '1 1 320px' }}>
            <h2 id="over-h">You’re past your plan’s limit</h2>
            <p>
              You have {seats} people on a plan for {plan.cap.toLocaleString()}.{' '}
              {fits ? `Subscribe to “${fits.name}” so everyone can keep signing in.` : 'Contact us for a plan this size so everyone can keep signing in.'}
            </p>
          </div>
          {fits ? (
            <button type="button" className="sa-btn is-danger" disabled={busy !== null} onClick={() => void choose(fits)}>
              {busy === fits.cap ? 'Opening Paystack…' : `Subscribe · ${naira(period === 'yearly' ? fits.m * 12 : fits.m)} ${period === 'yearly' ? 'a year' : 'a month'}`}
            </button>
          ) : (
            <a className="sa-btn is-danger" href="mailto:hello@apraizal.net?subject=Apraizal%20plan%20for%20over%201%2C000%20people">Contact us</a>
          )}
        </section>
      )}

      <section className="sa-plan-banner">
        <div style={{ flex: '1 1 300px' }}>
          <p className="sa-eyebrow" style={{ color: '#E8836B' }}>CURRENT PLAN</p>
          <p className="sa-serif" style={{ margin: '6px 0 0', fontSize: 24, fontWeight: 700, color: '#FFFFFF' }}>{sub.loaded ? plan.name : 'Loading…'}</p>
          <p style={{ margin: '4px 0 0', fontSize: 14, color: '#B7BCC4' }}>{sub.loaded ? planPrice : ''}</p>
        </div>
        <div style={{ flex: '1 1 280px' }}>
          <p style={{ margin: 0, fontSize: 14, fontWeight: 600, color: '#FFFFFF' }}>{seats} of {plan.cap.toLocaleString()} seats used</p>
          <div className="sa-seat-bar" aria-hidden><span style={{ width: `${pct}%`, background: over ? '#F06B4F' : pct >= 80 ? '#E8836B' : '#9CC8B2' }} /></div>
          <p style={{ margin: '8px 0 0', fontSize: 13, color: '#B7BCC4' }}>
            {over
              ? `${seats - plan.cap} ${seats - plan.cap === 1 ? 'person' : 'people'} over the limit. Subscribe to a bigger plan below.`
              : seats === plan.cap ? 'Every seat is in use. Upgrade before adding anyone else.'
                : pct >= 80 ? 'You’re close to the limit. Upgrade before adding more people so nobody is locked out.' : 'Plenty of room. Seats count everyone who can sign in.'}
          </p>
        </div>
      </section>
      {sub.failed && <p role="alert" className="sa-form-error" style={{ marginTop: 10 }}>Your plan didn’t load. <button type="button" className="sa-link" onClick={sub.reload}>Try again</button></p>}

      <div className="sa-head-row" style={{ marginTop: 24, alignItems: 'center' }}>
        <h2 className="sa-serif sa-section-title">Plans</h2>
        <div role="tablist" aria-label="Billing period" className="sa-seg">
          <button type="button" role="tab" aria-selected={period === 'monthly'} onClick={() => setPeriod('monthly')}>Monthly</button>
          <button type="button" role="tab" aria-selected={period === 'yearly'} onClick={() => setPeriod('yearly')}>Yearly</button>
        </div>
      </div>
      <div className="sa-plans">
        {PLANS.map((p) => {
          const current = p.cap === plan.cap;
          const tooSmall = p.cap < seats;
          const recommended = over && fits?.cap === p.cap;
          let note = '';
          if (current) note = over ? `${seats} of ${p.cap.toLocaleString()} seats used · over the limit` : `${seats} of ${p.cap.toLocaleString()} seats used`;
          else if (recommended) note = `Recommended: fits your ${seats} people`;
          else if (tooSmall) note = `You have ${seats} people`;
          else if (p.m) note = `Room for ${(p.cap - seats).toLocaleString()} more`;
          return (
            <div key={p.cap} className={`sa-card sa-plan${current ? ' is-current' : ''}${recommended ? ' is-recommended' : ''}`}>
              <p style={{ margin: 0, fontSize: 14, fontWeight: 600 }}>{p.name}</p>
              <p className="sa-plan-price" style={{ marginTop: 6 }}>{p.m === 0 ? 'Free' : naira(period === 'yearly' ? p.m * 12 : p.m)}</p>
              <p className="sa-hint" style={{ margin: 0 }}>{p.m === 0 ? 'No card needed' : period === 'yearly' ? 'per year' : 'per month'}</p>
              <button
                type="button" className={`sa-btn is-sm${current || tooSmall ? '' : ' is-dark'}`} style={{ marginTop: 12 }}
                disabled={current || busy !== null} onClick={() => void choose(p)}
              >
                {current ? 'Current plan' : busy === p.cap ? 'Opening Paystack…' : tooSmall ? 'Too small' : 'Switch to this plan'}
              </button>
              {note && <p className="sa-hint" style={{ margin: '4px 0 0' }}>{note}</p>}
            </div>
          );
        })}
      </div>
      {confirmFree && (
        <div className="sa-card sa-pad" role="alert" style={{ marginTop: 12 }}>
          <p style={{ margin: '0 0 10px', fontSize: 14 }}>
            Switch to “Up to 10 users”? Your paid plan stops renewing. You keep it until {longDate(s?.endDate) || 'the end of what you’ve paid for'}, then move to the free plan.
          </p>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button type="button" className="sa-btn is-sm is-danger" onClick={() => void toFree()} disabled={busy !== null}>{busy === 0 ? 'Switching…' : 'Switch to the free plan'}</button>
            <button type="button" className="sa-btn is-sm" onClick={() => setConfirmFree(false)}>Keep my plan</button>
          </div>
        </div>
      )}
      {error && <p role="alert" className="sa-form-error" style={{ marginTop: 8 }}>{error}</p>}

      <div className="sa-settings-cols" style={{ marginTop: 22 }}>
        <section className="sa-card sa-pad">
          <h2 className="sa-serif" style={{ margin: '0 0 8px', fontSize: 18 }}>Invoices</h2>
          {invoices.data.map((i) => (
            <div key={i.id} className="sa-list-row" style={{ justifyContent: 'space-between', padding: '10px 0' }}>
              <span>
                {longDate(i.paidAt || i.createdAt)} · {i.userCount ? PLANS.find((p) => p.cap === i.userCount)?.name || `Up to ${i.userCount.toLocaleString()} users` : 'Plan'}
                {i.billingPeriod === 'yearly' ? ', yearly' : ''}
              </span>
              <span className="sa-mono">{i.currency === 'NGN' ? naira(i.amount) : `${i.currency} ${i.amount.toLocaleString()}`}</span>
            </div>
          ))}
          {invoices.loaded && !invoices.data.length && !invoices.failed && <p className="sa-hint" style={{ margin: 0 }}>No invoices on the Free plan.</p>}
          {invoices.failed && <p role="alert" className="sa-form-error" style={{ margin: 0 }}>Invoices didn’t load. <button type="button" className="sa-link" onClick={invoices.reload}>Try again</button></p>}
        </section>
        <section className="sa-card sa-pad">
          <h2 className="sa-serif" style={{ margin: '0 0 8px', fontSize: 18 }}>Payment method</h2>
          <p style={{ margin: 0, fontSize: 14 }}>
            {card
              ? `${card.brand} ending ${card.last4}${card.expMonth && card.expYear ? ` · expires ${card.expMonth.padStart(2, '0')}/${card.expYear.slice(-2)}` : ''}${card.bank ? ` · ${card.bank}` : ''}`
              : 'No card yet. You add one on Paystack when you switch to a paid plan.'}
          </p>
          <p className="sa-hint" style={{ margin: '6px 0 0' }}>Needed before switching to a paid plan. You’re charged from the day you switch.</p>
        </section>
      </div>
    </>
  );
}
