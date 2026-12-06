import { useEffect, useId, useMemo, useState, type FormEvent } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import api from '../../services/api';
import { useAuth } from '../../context/useAuth';
import { useStaff } from '../staffContext';
import { usePush } from '../../pwa/push';
import { useInstall } from '../../pwa/install';
import { errorText } from '../taskApi';
import { teamLeadsOf, teamNamesOf } from '../taskDetailModel';
import AdminSettings from '../lead/AdminSettings';

/** Where people manage their profile. Set VITE_VOLINT_SUITE_URL to show the "Open Volint Suite" button. */
const SUITE_URL = (import.meta.env.VITE_VOLINT_SUITE_URL as string | undefined)?.trim() || '';

const browserZone = () => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || '';
  } catch {
    return '';
  }
};
const allZones = (): string[] => {
  try {
    return (Intl as unknown as { supportedValuesOf?: (k: string) => string[] }).supportedValuesOf?.('timeZone') || [];
  } catch {
    return [];
  }
};

/** Account Settings: profile (from Volint Suite), password, and notifications. An admin gets the organisation instead of a profile. */
export default function Settings() {
  const { user, logout } = useAuth();
  const { org, role } = useStaff();
  const navigate = useNavigate();
  const { hash } = useLocation();
  const me = user?.id || '';
  const member = org?.members?.find((m) => m.userId === me);
  const jobTitle = user?.jobTitle || member?.user?.jobTitle || '';
  const teams = teamNamesOf(org, me);
  const leadNames = teamLeadsOf(org, me).filter((l) => l.id !== me).map((l) => l.name);

  // Arriving from the bell's "Notification settings": scroll to that section.
  useEffect(() => {
    if (hash) document.getElementById(hash.slice(1))?.scrollIntoView({ block: 'start' });
  }, [hash]);

  const signOut = () => {
    logout();
    navigate('/login', { replace: true });
  };

  return (
    <>
      <h1 className="sa-serif sa-page-title">{role === 'admin' ? 'Settings' : 'Account Settings'}</h1>
      <p className="sa-hint" style={{ marginTop: 4, fontSize: 13 }}>
        {role === 'admin'
          ? 'Organisation details, the motivational quotes your people see, and help.'
          : 'Your profile, role and team come from Volint Suite. Changes made there show up here automatically.'}
      </p>
      {role === 'admin' && <AdminSettings />}
      <div className="sa-settings-cols" style={role === 'admin' ? { marginTop: 18 } : undefined}>
        {/* Admins manage the organisation here, not a profile of their own. */}
        {role !== 'admin' && (
        <section className="sa-card sa-pad" aria-labelledby="profile-h">
          <div className="sa-head-row" style={{ alignItems: 'center', marginBottom: 14 }}>
            <h2 id="profile-h" className="sa-serif" style={{ fontSize: 19 }}>Profile</h2>
            <span className="sa-tag">FROM VOLINT SUITE</span>
          </div>
          <dl className="sa-profile">
            <div><dt>NAME</dt><dd>{user?.name || user?.email}</dd></div>
            <div><dt>JOB TITLE</dt><dd>{jobTitle || 'Not set'}</dd></div>
            <div><dt>APRAIZAL ROLE</dt><dd>{role === 'lead' ? 'Team lead' : 'Team member'}</dd></div>
            <div><dt>TEAM</dt><dd>{teams.length ? `${teams.join(', ')}${role === 'lead' ? ' · you lead this team' : leadNames.length ? ` · team lead ${leadNames.join(', ')}` : ''}` : 'No team'}</dd></div>
          </dl>
          <p className="sa-hint" style={{ marginTop: 10 }}>These can't be edited here. Your admin manages them in Apraizal or Volint Suite.</p>
          {SUITE_URL && (
            <a href={SUITE_URL} target="_blank" rel="noopener noreferrer" className="sa-btn is-outline is-block" style={{ marginTop: 14 }}>
              Open Volint Suite<span className="visually-hidden"> (opens in a new tab)</span>
            </a>
          )}
        </section>
        )}
        <PasswordSection />
      </div>
      <NotificationsSection />
      <div className="sa-phone-only" style={{ marginTop: 18 }}>
        <button type="button" className="sa-btn is-danger-outline is-block" onClick={signOut}>Sign out</button>
      </div>
    </>
  );
}

function PasswordSection() {
  const ids = useId();
  const { toast } = useStaff();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!current || !next) return setError('Fill in your current and new password.');
    if (next.length < 8) return setError('Use at least 8 characters for the new password.');
    if (next === current) return setError('Choose a password different from your current one.');
    setBusy(true);
    setError('');
    try {
      await api.post('/auth/change-password', { currentPassword: current, newPassword: next });
      setCurrent('');
      setNext('');
      toast('Password updated.');
    } catch (err) {
      const status = (err as { response?: { status?: number } })?.response?.status;
      setError(status === 401 ? 'Your current password is not right.' : errorText(err, "Your password didn't change. Try again."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="sa-card sa-pad" aria-labelledby={`${ids}-h`}>
      <h2 id={`${ids}-h`} className="sa-serif" style={{ fontSize: 19, marginBottom: 14 }}>Security</h2>
      <form onSubmit={submit} noValidate>
        <label htmlFor={`${ids}-cur`} className="sa-label is-caps">CURRENT PASSWORD</label>
        <input id={`${ids}-cur`} type="password" className="sa-input" value={current} autoComplete="current-password" onChange={(e) => setCurrent(e.target.value)} />
        <label htmlFor={`${ids}-new`} className="sa-label is-caps" style={{ marginTop: 14 }}>NEW PASSWORD</label>
        <input id={`${ids}-new`} type="password" className="sa-input" value={next} autoComplete="new-password" onChange={(e) => setNext(e.target.value)} />
        <p className="sa-hint" style={{ marginTop: 6 }}>At least 8 characters. You'll stay signed in on this device.</p>
        {error && <p className="sa-form-error" role="alert">{error}</p>}
        <button type="submit" className="sa-btn is-dark is-block" style={{ marginTop: 16 }} disabled={busy}>{busy ? 'Updating…' : 'Update Password'}</button>
      </form>
    </section>
  );
}

type NotifyItem = { key: string; label: string; sub: string; push: boolean; email: boolean };
type Quiet = { on: boolean; from: string; to: string; weekends: boolean };
type NotifyView = { items: NotifyItem[]; quiet: Quiet; digest: boolean };
type Prefs = { timezone: string | null; weeklyPrompts: boolean; devices: number; notify?: NotifyView };
type NotifyChange = { push?: Record<string, boolean>; email?: Record<string, boolean>; quiet?: Partial<Quiet>; digest?: boolean };

const DIGEST_HINT = {
  admin: (org: string) => `Every Monday at 8:00: what needs attention across ${org}, appraisals waiting and seats used.`,
  lead: () => 'Every Monday at 8:00: your week ahead, plus what your team has waiting to verify.',
  member: () => 'Every Monday at 8:00: tasks due this week, anything returned, and how your OKRs moved.',
};

const PUSH_HINT: Record<string, string> = {
  checking: 'Checking this device…',
  unsupported: "This browser can't show notifications. Try Chrome, Edge, Firefox or Safari.",
  'needs-install': 'On iPhone and iPad, install the app first; Apple only allows push for installed web apps.',
  unavailable: "Notifications to devices aren't switched on for Apraizal yet.",
  denied: 'Notifications are blocked for this site. Allow them in your browser settings, then come back here.',
  off: 'Turn them on and your browser asks for permission once.',
  on: 'Your choices below decide which ones you get. Turn this off on a shared computer.',
};

const BellIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#E8836B" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M6 9a6 6 0 0 1 12 0c0 6 2.5 7.5 2.5 7.5h-17S6 15 6 9z" /><path d="M10 20a2 2 0 0 0 4 0" />
  </svg>
);

function NotificationsSection() {
  const ids = useId();
  const { toast, org, role } = useStaff();
  const push = usePush();
  const app = useInstall();
  const [prefs, setPrefs] = useState<Prefs | null>(null);
  const [failed, setFailed] = useState(false);
  const [saving, setSaving] = useState('');
  const [error, setError] = useState('');
  const zones = useMemo(allZones, []);
  const detected = browserZone();

  useEffect(() => {
    api.get('/notifications/preferences', { params: { orgId: org?.id } }).then((res) => setPrefs(res.data)).catch(() => setFailed(true));
  }, [push.status, org?.id]);

  const changeNotify = async (change: NotifyChange, what: string, done?: string) => {
    if (!prefs?.notify) return;
    setSaving(what);
    setError('');
    const before = prefs;
    const n = prefs.notify;
    setPrefs({
      ...prefs,
      notify: {
        items: n.items.map((i) => ({ ...i, push: change.push?.[i.key] ?? i.push, email: change.email?.[i.key] ?? i.email })),
        quiet: { ...n.quiet, ...change.quiet },
        digest: change.digest ?? n.digest,
      },
    });
    try {
      const res = await api.patch('/notifications/preferences', { notify: change }, { params: { orgId: org?.id } });
      setPrefs((p) => ({ ...(p || before), ...res.data }));
      if (done) toast(done);
    } catch (err) {
      setPrefs(before);
      setError(errorText(err, "That setting didn't save. Try again."));
    } finally {
      setSaving('');
    }
  };

  const patch = async (change: Partial<Prefs>, what: string, done: string) => {
    if (!prefs) return;
    setSaving(what);
    setError('');
    const before = prefs;
    setPrefs({ ...prefs, ...change });
    try {
      const res = await api.patch('/notifications/preferences', change);
      setPrefs((p) => ({ ...(p || before), ...res.data }));
      toast(done);
    } catch (err) {
      setPrefs(before);
      setError(errorText(err, "That setting didn't save. Try again."));
    } finally {
      setSaving('');
    }
  };

  const install = async () => {
    if (app.needsIosSteps) {
      toast('In Safari, tap the Share button, then Add to Home Screen. Apraizal then opens like an app.');
      return;
    }
    toast('Your browser now asks you to confirm the install. Apraizal then opens like an app.');
    await app.install();
  };

  const sendTest = async () => {
    setSaving('test');
    setError('');
    try {
      await api.post('/notifications/push/test');
      toast('Test sent. It should pop up on this device in a moment.');
    } catch (err) {
      setError(errorText(err, "The test didn't send. Try again."));
    } finally {
      setSaving('');
    }
  };

  const on = push.status === 'on';
  const zone = prefs?.timezone || '';
  const zoneOptions = zones.length ? zones : [zone, detected, 'Africa/Lagos', 'Europe/London', 'UTC'].filter(Boolean);
  const canInstall = !app.installed && (app.canPrompt || app.needsIosSteps);

  return (
    <section id="notif-settings" className="sa-card sa-pad" style={{ marginTop: 18, scrollMarginTop: 80 }} aria-labelledby={`${ids}-h`}>
      <div className="sa-head-row">
        <div>
          <h2 id={`${ids}-h`} className="sa-serif" style={{ fontSize: 19 }}>Notifications</h2>
          <p className="sa-hint" style={{ marginTop: 4 }}>Everything always appears under the bell. Choose what also reaches you as a push notification or an email.</p>
        </div>
        <span className="sa-tag">YOUR CHOICE · NOT SET BY YOUR ADMIN</span>
      </div>

      <div className={`sa-device${on ? ' is-on' : ''}`}>
        <span aria-hidden="true" style={{ width: 40, height: 40, borderRadius: 10, background: '#161B22', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><BellIcon /></span>
        <div className="sa-device-text">
          <p>{on ? 'Push notifications are on for this device' : 'Push notifications are off on this device'}</p>
          <p className="sa-hint" style={{ marginTop: 2 }}>{PUSH_HINT[push.status]}</p>
          {prefs && prefs.devices > 0 && <p className="sa-hint" style={{ marginTop: 2 }}>On for {prefs.devices === 1 ? '1 device' : `${prefs.devices} devices`} in all.</p>}
        </div>
        {canInstall && <button type="button" className="sa-btn is-outline is-sm" onClick={() => void install()}>Install app</button>}
        {(on || push.status === 'off') && (
          <button type="button" className={`sa-btn is-sm${on ? '' : ' is-accent'}`} disabled={push.busy} onClick={on ? push.disable : push.enable}>
            {push.busy ? 'Working…' : on ? 'Turn off' : 'Turn on push'}
          </button>
        )}
      </div>
      {push.error && <p className="sa-form-error" role="alert">{push.error}</p>}

      {failed ? (
        <p className="sa-form-error" role="alert">We couldn't load your notification settings. Reload the page to try again.</p>
      ) : !prefs ? (
        <p className="sa-hint" role="status" style={{ marginTop: 16 }}>Loading…</p>
      ) : (
        <>
          {prefs.notify && (
            <>
              <div role="table" aria-label="Notification choices" className="sa-np-table">
                <div role="row" className="sa-np-row is-head">
                  <span role="columnheader">WHEN</span><span role="columnheader">PUSH</span><span role="columnheader">EMAIL</span>
                </div>
                {prefs.notify.items.map((it) => (
                  <div role="row" key={it.key} className="sa-np-row">
                    <div role="cell"><p className="sa-np-label">{it.label}</p><p className="sa-hint" style={{ margin: '2px 0 0' }}>{it.sub || 'Shown under the bell either way.'}</p></div>
                    <div role="cell">
                      <button
                        type="button" role="switch" aria-checked={it.push} aria-label={`Push: ${it.label}`} className={`sa-switch${on ? '' : ' is-pale'}`}
                        disabled={saving === `p-${it.key}`}
                        onClick={() => void changeNotify({ push: { [it.key]: !it.push } }, `p-${it.key}`, !on && !it.push ? 'Saved. Turn on push for this device above so it can reach you.' : undefined)}
                      ><span /></button>
                    </div>
                    <div role="cell">
                      <button
                        type="button" role="switch" aria-checked={it.email} aria-label={`Email: ${it.label}`} className="sa-switch"
                        disabled={saving === `e-${it.key}`} onClick={() => void changeNotify({ email: { [it.key]: !it.email } }, `e-${it.key}`)}
                      ><span /></button>
                    </div>
                  </div>
                ))}
              </div>
              <p className="sa-hint" style={{ marginTop: 8 }}>
                {on
                  ? 'Push goes to every device where you’ve turned it on. Email goes to your Volint Suite address.'
                  : 'Push is off on this device, so pale switches are saved but won’t buzz here yet. Email goes to your Volint Suite address.'}
              </p>

              <div className="sa-setting">
                <button
                  type="button" role="switch" aria-checked={prefs.notify.quiet.on} aria-label="Quiet hours" className="sa-switch" disabled={saving === 'quiet'}
                  onClick={() => void changeNotify({ quiet: { on: !prefs.notify!.quiet.on } }, 'quiet')}
                ><span /></button>
                <div className="sa-setting-text">
                  <p>Quiet hours</p>
                  <p className="sa-hint" style={{ marginTop: 2 }}>No push notifications during these hours. Anything that arrives waits under the bell, and nothing is lost.</p>
                  {prefs.notify.quiet.on && (
                    <>
                      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginTop: 10 }}>
                        <label style={{ fontSize: 13, fontWeight: 600 }}>From
                          <input type="time" className="sa-input" style={{ display: 'block', marginTop: 6 }} value={prefs.notify.quiet.from} onChange={(e) => e.target.value && void changeNotify({ quiet: { from: e.target.value } }, 'quiet')} />
                        </label>
                        <label style={{ fontSize: 13, fontWeight: 600 }}>To
                          <input type="time" className="sa-input" style={{ display: 'block', marginTop: 6 }} value={prefs.notify.quiet.to} onChange={(e) => e.target.value && void changeNotify({ quiet: { to: e.target.value } }, 'quiet')} />
                        </label>
                        <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, fontWeight: 600, marginTop: 22 }}>
                          <input type="checkbox" checked={prefs.notify.quiet.weekends} onChange={(e) => void changeNotify({ quiet: { weekends: e.target.checked } }, 'quiet')} style={{ width: 18, height: 18 }} />
                          Quiet all weekend
                        </label>
                      </div>
                      <p className="sa-hint" style={{ margin: '6px 0 0' }}>Times are in your time zone ({(zone || 'Africa/Lagos').replace(/_/g, ' ')}).</p>
                    </>
                  )}
                </div>
              </div>

              <div className="sa-setting">
                <button
                  type="button" role="switch" aria-checked={prefs.notify.digest} aria-label="Monday summary email" className="sa-switch" disabled={saving === 'digest'}
                  onClick={() => void changeNotify({ digest: !prefs.notify!.digest }, 'digest')}
                ><span /></button>
                <div className="sa-setting-text">
                  <p>Monday summary email</p>
                  <p className="sa-hint" style={{ marginTop: 2 }}>{DIGEST_HINT[role](org?.name || 'your organisation')}</p>
                </div>
              </div>
            </>
          )}
          <div className="sa-setting">
            <button
              type="button" role="switch" aria-checked={prefs.weeklyPrompts} aria-labelledby={`${ids}-wp`} className="sa-switch" disabled={saving === 'prompts'}
              onClick={() => patch({ weeklyPrompts: !prefs.weeklyPrompts }, 'prompts', prefs.weeklyPrompts ? 'Monday and Friday prompts off.' : 'Monday and Friday prompts on.')}
            >
              <span />
            </button>
            <div className="sa-setting-text">
              <p id={`${ids}-wp`}>Monday and Friday prompts</p>
              <p className="sa-hint" style={{ marginTop: 2 }}>A Monday morning nudge to plan your week, and a Friday afternoon one to mark what you did.</p>
            </div>
          </div>
          <div className="sa-setting">
            <div className="sa-setting-text">
              <label htmlFor={`${ids}-tz`} style={{ display: 'block', fontSize: 15, fontWeight: 600 }}>Time zone</label>
              <p className="sa-hint" style={{ margin: '2px 0 8px' }}>Prompts arrive at 8:30 am on Monday and 4:30 pm on Friday in this time zone.</p>
              <select
                id={`${ids}-tz`} className="sa-select" style={{ width: '100%', maxWidth: 360 }} value={zone} disabled={saving === 'tz'}
                onChange={(e) => patch({ timezone: e.target.value }, 'tz', 'Time zone saved.')}
              >
                {!zone && <option value="">Africa/Lagos (default)</option>}
                {zoneOptions.map((z) => <option key={z} value={z}>{z.replace(/_/g, ' ')}</option>)}
              </select>
              {detected && detected !== zone && (
                <button type="button" className="sa-link is-underline" style={{ display: 'block', marginTop: 6 }} onClick={() => patch({ timezone: detected }, 'tz', 'Time zone saved.')}>
                  Use this device's time zone ({detected.replace(/_/g, ' ')})
                </button>
              )}
            </div>
          </div>
        </>
      )}
      {error && <p className="sa-form-error" role="alert">{error}</p>}
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 18 }}>
        <button type="button" className="sa-btn is-outline is-sm" disabled={saving === 'test' || !on} onClick={() => void sendTest()}>Send me a test notification</button>
        <span className="sa-hint" style={{ alignSelf: 'center' }}>{on ? 'Changes save automatically.' : 'Turn on push first to send a test.'}</span>
      </div>
    </section>
  );
}
