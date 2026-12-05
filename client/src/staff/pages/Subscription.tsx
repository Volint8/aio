import { useState } from 'react';
import { Navigate } from 'react-router-dom';
import { cancelSubscription, getCurrentSubscription, type SubscriptionResponse } from '../../services/subscriptionService';
import { initializePayment, redirectToPaystack } from '../../services/paymentService';
import { useStaff } from '../staffContext';
import { errorText } from '../taskApi';
import { dateLabel } from '../week';
import { useLoad } from '../lead/leadApi';
import { peopleOf } from '../lead/leadModel';

/** Plans by team size, in naira. Yearly is twelve months' price. */
const PLANS = [
  { users: 10, monthly: 0 },
  { users: 100, monthly: 10000 },
  { users: 250, monthly: 25000 },
  { users: 500, monthly: 55000 },
  { users: 1000, monthly: 110000 },
];
const naira = (n: number) => `₦${n.toLocaleString('en-NG')}`;
const NONE: SubscriptionResponse = { subscription: null, isActive: false, isTrial: false, isExpired: false, isCancelled: false };
const longDate = (iso: string | null | undefined) => (iso ? `${dateLabel(iso.slice(0, 10))} ${iso.slice(0, 4)}` : '');

/** Subscription (admin): the current plan and seats, the plans, and paying through Paystack. */
export default function Subscription() {
  const { role, org, toast } = useStaff();
  const sub = useLoad(role === 'admin' ? getCurrentSubscription : null, org?.id, NONE);
  const [period, setPeriod] = useState<'monthly' | 'yearly'>('monthly');
  const [busy, setBusy] = useState<number | 'cancel' | null>(null);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [error, setError] = useState('');

  if (role !== 'admin') return <Navigate to="/home" replace />;
  const s = sub.data.subscription;
  const paid = Boolean(s && (sub.data.isActive || sub.data.isTrial) && !sub.data.isExpired);
  const cap = paid && s?.userCount ? s.userCount : 10;
  const seats = peopleOf(org).length;
  const current = PLANS.find((p) => p.users === cap) || PLANS[0];
  const pct = Math.min(100, Math.round((seats / cap) * 100));

  let status = 'Free plan';
  if (sub.data.isTrial) status = `Trial${s?.trialEndDate ? ` until ${longDate(s.trialEndDate)}` : ''}`;
  else if (sub.data.isCancelled) status = `Cancelled${s?.endDate ? `. You keep it until ${longDate(s.endDate)}` : ''}`;
  else if (sub.data.isExpired) status = 'Expired. You’re on the free plan.';
  else if (paid) status = `${s?.period === 'yearly' ? 'Yearly' : 'Monthly'}${s?.endDate ? ` · renews ${longDate(s.endDate)}` : ''}`;

  const choose = async (users: number) => {
    if (!org || busy !== null) return;
    if (users < seats) {
      setError(`You have ${seats} people, more than the ${users}-person plan allows. Remove people first, or choose a bigger plan.`);
      return;
    }
    setBusy(users);
    setError('');
    try {
      const res = await initializePayment({ plan: 'standard', billingPeriod: period, currency: 'NGN', userCount: users }, org.id);
      redirectToPaystack(res.authorizationUrl);
    } catch (err) {
      setError(errorText(err, 'We couldn’t start the payment. Try again.'));
      setBusy(null);
    }
  };

  const cancel = async () => {
    if (!org || busy !== null) return;
    setBusy('cancel');
    try {
      await cancelSubscription(org.id);
      toast('Subscription cancelled. You keep your plan until the end of what you’ve paid for.');
      setConfirmCancel(false);
      sub.reload();
    } catch (err) {
      setError(errorText(err, 'It wasn’t cancelled. Try again.'));
    } finally {
      setBusy(null);
    }
  };

  return (
    <>
      <h1 className="sa-serif sa-page-title">Subscription</h1>
      <p className="sa-hint" style={{ marginTop: 4, fontSize: 13 }}>Priced by team size, in Nigerian naira (NGN).</p>

      <section className="sa-plan-banner">
        <div style={{ flex: '1 1 300px' }}>
          <p className="sa-eyebrow" style={{ color: '#E8836B' }}>CURRENT PLAN</p>
          <p className="sa-serif" style={{ margin: '6px 0 0', fontSize: 24, fontWeight: 700, color: '#FFFFFF' }}>
            {!sub.loaded ? 'Loading…' : current.monthly ? `Up to ${cap.toLocaleString()} people` : 'Free · up to 10 people'}
          </p>
          <p style={{ margin: '4px 0 0', fontSize: 14, color: '#B7BCC4' }}>{sub.loaded ? status : ''}</p>
        </div>
        <div style={{ flex: '1 1 280px' }}>
          <p style={{ margin: 0, fontSize: 14, fontWeight: 600, color: '#FFFFFF' }}>{seats} of {cap.toLocaleString()} seats used</p>
          <div className="sa-seat-bar" aria-hidden><span style={{ width: `${pct}%`, background: pct >= 90 ? '#E8836B' : '#9CC8B2' }} /></div>
          <p style={{ margin: '8px 0 0', fontSize: 13, color: '#B7BCC4' }}>{pct >= 80 ? 'Nearly full. Upgrade before adding more people.' : 'Room to grow on this plan.'}</p>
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
          const isCurrent = p.users === current.users && (p.monthly === 0 || (paid && s?.period === period));
          const price = period === 'yearly' ? p.monthly * 12 : p.monthly;
          return (
            <div key={p.users} className={`sa-card sa-plan${isCurrent ? ' is-current' : ''}`}>
              <p style={{ margin: 0, fontSize: 14, fontWeight: 600 }}>{p.monthly ? `Up to ${p.users.toLocaleString()} people` : 'Free · up to 10 people'}</p>
              <p className="sa-plan-price">{p.monthly ? naira(price) : '₦0'}</p>
              <p className="sa-hint" style={{ margin: 0 }}>{p.monthly ? (period === 'yearly' ? 'per year' : 'per month') : 'always free'}</p>
              {p.monthly ? (
                <button type="button" className={`sa-btn is-sm ${isCurrent ? '' : 'is-dark'}`} style={{ marginTop: 12 }} disabled={isCurrent || busy !== null} onClick={() => void choose(p.users)}>
                  {isCurrent ? 'Current plan' : busy === p.users ? 'Opening Paystack…' : p.users > cap ? 'Upgrade' : 'Switch'}
                </button>
              ) : (
                <button type="button" className="sa-btn is-sm" style={{ marginTop: 12 }} disabled>{isCurrent ? 'Current plan' : 'Free'}</button>
              )}
            </div>
          );
        })}
      </div>
      <p className="sa-hint" style={{ marginTop: 10 }}>You pay securely with Paystack. You’re charged from the day you switch.</p>
      {error && <p role="alert" className="sa-form-error" style={{ marginTop: 8 }}>{error}</p>}

      {paid && !sub.data.isCancelled && (
        <section className="sa-card sa-pad" style={{ marginTop: 22 }}>
          <h2 className="sa-serif" style={{ margin: '0 0 6px', fontSize: 18 }}>Cancel subscription</h2>
          {confirmCancel ? (
            <>
              <p style={{ margin: '0 0 10px', fontSize: 14 }}>Cancel your plan? You keep it until {longDate(s?.endDate) || 'the end of the billing period'}, then move to the free plan of 10 people.</p>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button type="button" className="sa-btn is-sm is-danger" onClick={() => void cancel()} disabled={busy !== null}>{busy === 'cancel' ? 'Cancelling…' : 'Yes, cancel'}</button>
                <button type="button" className="sa-btn is-sm" onClick={() => setConfirmCancel(false)}>Keep my plan</button>
              </div>
            </>
          ) : (
            <>
              <p className="sa-hint" style={{ margin: '0 0 10px' }}>You keep your plan until the end of what you’ve paid for.</p>
              <button type="button" className="sa-btn is-sm is-danger-outline" onClick={() => setConfirmCancel(true)}>Cancel subscription</button>
            </>
          )}
        </section>
      )}
    </>
  );
}
