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

/** Plans by the size of the organisation, in naira a month, as on apraizal.net. From 250 staff the price is agreed with us. */
type Plan = { cap: number; name: string; m: number };
const PLANS: Plan[] = [
  { cap: 9, name: 'Fewer than 10 staff', m: 0 },
  { cap: 99, name: '10 to 99 staff', m: 50000 },
  { cap: 249, name: '100 to 249 staff', m: 150000 },
];
const CONTACT = 'mailto:hello@apraizal.net?subject=Apraizal%20plan%20for%20250%20staff%20or%20more';
/** A plan bought before these prices: it keeps its seats until it ends. */
const legacyPlan = (cap: number): Plan => ({ cap, name: `Up to ${cap.toLocaleString()} staff`, m: 0 });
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
  const [busy, setBusy] = useState<number | null>(null);
  const [confirmFree, setConfirmFree] = useState(false);
  const [error, setError] = useState('');

  if (!admin) return <Navigate to="/home" replace />;
  const s = sub.data.subscription;
  const paid = Boolean(s && (sub.data.isActive || sub.data.isTrial) && !sub.data.isExpired && (s.userCount || 0) > PLANS[0].cap);
  const plan = paid && s ? PLANS.find((p) => p.cap === s.userCount) || legacyPlan(s.userCount) : PLANS[0];
  const seats = peopleOf(org).length;
  const pct = Math.min(100, Math.round((seats / plan.cap) * 100));
  // Past the limit: the smallest paid plan that fits everyone is the one to subscribe to.
  const over = seats > plan.cap;
  const fits = PLANS.find((p) => p.m > 0 && p.cap >= seats) || null;
  const card = invoices.data.find((i) => i.card)?.card || null;

  let planPrice = !paid ? 'Free · no card needed' : plan.m ? `${naira(plan.m)} per month, per organisation` : 'Your earlier plan, kept until it ends';
  if (sub.data.isTrial && s?.trialEndDate) planPrice += ` · trial until ${longDate(s.trialEndDate)}`;
  else if (sub.data.isCancelled && s?.endDate) planPrice += ` · cancelled, ends ${longDate(s.endDate)}`;
  else if (paid && s?.endDate) planPrice += ` · renews ${longDate(s.endDate)}`;

  const choose = async (p: Plan) => {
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
      const res = await initializePayment({ plan: 'standard', billingPeriod: 'monthly', currency: 'NGN', userCount: p.cap }, org.id);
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
      toast(`Plan changed to “${PLANS[0].name}” from ${longDate(s?.endDate) || 'the end of what you’ve paid for'}.`);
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
      <p className="sa-hint" style={{ marginTop: 4, fontSize: 13 }}>Priced by the size of your organisation: one monthly price, every feature included. Same plans as on apraizal.net.</p>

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
              {busy === fits.cap ? 'Opening Paystack…' : `Subscribe · ${naira(fits.m)} a month`}
            </button>
          ) : (
            <a className="sa-btn is-danger" href={CONTACT}>Contact us</a>
          )}
        </section>
      )}

      <section className="sa-plan-banner">
        <div style={{ flex: '1 1 300px' }}>
          <p className="sa-eyebrow" style={{ color: 'var(--stamp)' }}>CURRENT PLAN</p>
          <p className="sa-serif" style={{ margin: '6px 0 0', fontSize: 24, fontWeight: 700, color: 'var(--on-panel)' }}>{sub.loaded ? plan.name : 'Loading…'}</p>
          <p style={{ margin: '4px 0 0', fontSize: 14, color: 'var(--panel-muted)' }}>{sub.loaded ? planPrice : ''}</p>
        </div>
        <div style={{ flex: '1 1 280px' }}>
          <p style={{ margin: 0, fontSize: 14, fontWeight: 600, color: 'var(--on-panel)' }}>{seats} of {plan.cap.toLocaleString()} seats used</p>
          <div className="sa-seat-bar" aria-hidden><span style={{ width: `${pct}%`, background: over ? '#F08A7E' : pct >= 80 ? '#EBB940' : '#5FB3AD' }} /></div>
          <p style={{ margin: '8px 0 0', fontSize: 13, color: 'var(--panel-muted)' }}>
            {over
              ? `${seats - plan.cap} ${seats - plan.cap === 1 ? 'person' : 'people'} over the limit. Subscribe to a bigger plan below.`
              : seats === plan.cap ? 'Every seat is in use. Upgrade before adding anyone else.'
                : pct >= 80 ? 'You’re close to the limit. Upgrade before adding more people so nobody is locked out.' : 'Plenty of room. Seats count everyone who can sign in.'}
          </p>
        </div>
      </section>
      {sub.failed && <p role="alert" className="sa-form-error" style={{ marginTop: 10 }}>Your plan didn’t load. <button type="button" className="sa-link" onClick={sub.reload}>Try again</button></p>}

      <div className="sa-head-row" style={{ marginTop: 24, alignItems: 'center' }}>
        <h2 className="sa-section-title">Plans</h2>
        <p className="sa-hint">Free while you have fewer than <span className="sa-mono">10</span> staff.</p>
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
              <p className="sa-plan-price" style={{ marginTop: 6 }}>{p.m === 0 ? 'Free' : naira(p.m)}</p>
              <p className="sa-hint" style={{ margin: 0 }}>{p.m === 0 ? 'No card needed' : 'per month, per organisation'}</p>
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
        <div className={`sa-card sa-plan${over && !fits ? ' is-recommended' : ''}`}>
          <p style={{ margin: 0, fontSize: 14, fontWeight: 600 }}>250 staff or more</p>
          <p className="sa-plan-price sa-serif" style={{ marginTop: 6 }}>Contact us</p>
          <p className="sa-hint" style={{ margin: 0 }}>We will set a price with you</p>
          <a className="sa-btn is-sm" style={{ marginTop: 12 }} href={CONTACT}>Email hello@apraizal.net</a>
        </div>
      </div>
      {confirmFree && (
        <div className="sa-card sa-pad" role="alert" style={{ marginTop: 12 }}>
          <p style={{ margin: '0 0 10px', fontSize: 14 }}>
            Switch to the free plan, for fewer than 10 staff? Your paid plan stops renewing. You keep it until {longDate(s?.endDate) || 'the end of what you’ve paid for'}, then move to the free plan.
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
          <h2 style={{ margin: '0 0 8px', fontSize: 18 }}>Invoices</h2>
          {invoices.data.map((i) => (
            <div key={i.id} className="sa-list-row" style={{ justifyContent: 'space-between', padding: '10px 0' }}>
              <span>
                {longDate(i.paidAt || i.createdAt)} · {i.userCount ? (PLANS.find((p) => p.cap === i.userCount) || legacyPlan(i.userCount)).name : 'Plan'}
                {i.billingPeriod === 'yearly' ? ', yearly' : ''}
              </span>
              <span className="sa-mono">{i.currency === 'NGN' ? naira(i.amount) : `${i.currency} ${i.amount.toLocaleString()}`}</span>
            </div>
          ))}
          {invoices.loaded && !invoices.data.length && !invoices.failed && <p className="sa-hint" style={{ margin: 0 }}>No invoices on the Free plan.</p>}
          {invoices.failed && <p role="alert" className="sa-form-error" style={{ margin: 0 }}>Invoices didn’t load. <button type="button" className="sa-link" onClick={invoices.reload}>Try again</button></p>}
        </section>
        <section className="sa-card sa-pad">
          <h2 style={{ margin: '0 0 8px', fontSize: 18 }}>Payment method</h2>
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
