import { useEffect, useId, useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../../services/api';
import { useAuth } from '../../context/useAuth';
import { useStaff } from '../staffContext';
import { usePush } from '../../pwa/push';
import { useInstall } from '../../pwa/install';
import { errorText } from '../taskApi';
import { teamLeadsOf } from '../taskDetailModel';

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

/** Profile & settings: name and job title, notifications and weekly prompts, password, the app, sign out. */
export default function Settings() {
  const { user, logout } = useAuth();
  const { org } = useStaff();
  const navigate = useNavigate();
  const me = user?.id || '';
  const member = org?.members?.find((m) => m.userId === me) as { teams?: Array<{ name: string }>; primaryTeam?: { name: string } | null } | undefined;
  const teams = member?.teams?.map((t) => t.name).filter(Boolean) || (member?.primaryTeam ? [member.primaryTeam.name] : []);
  const leads = teamLeadsOf(org, me);

  const signOut = () => {
    logout();
    navigate('/login', { replace: true });
  };

  return (
    <div className="sa-page sa-narrow sa-settings">
      <h1 className="sa-settings-h1">Profile &amp; settings</h1>
      <ProfileSection />
      <dl className="sa-card sa-settings-facts">
        <div><dt>Team</dt><dd>{teams.length ? teams.join(', ') : 'No team yet'}</dd></div>
        <div><dt>Team lead</dt><dd>{leads.length ? leads.map((l) => l.name).join(', ') : 'None'}</dd></div>
        <div><dt>Email</dt><dd>{user?.email}</dd></div>
        <div><dt>Organisation</dt><dd>{org?.name}</dd></div>
      </dl>
      <NotificationsSection />
      <PasswordSection />
      <AppSection />
      <button type="button" className="sa-btn sa-signout" onClick={signOut}>Sign out</button>
    </div>
  );
}

function Section({ title, children, id }: { title: string; children: ReactNode; id: string }) {
  return (
    <section className="sa-card sa-settings-section" aria-labelledby={id}>
      <h2 id={id}>{title}</h2>
      {children}
    </section>
  );
}

function ProfileSection() {
  const { user, updateUser } = useAuth();
  const { toast } = useStaff();
  const ids = useId();
  const [name, setName] = useState(user?.name || '');
  const [jobTitle, setJobTitle] = useState(user?.jobTitle || '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const changed = name.trim() !== (user?.name || '') || jobTitle.trim() !== (user?.jobTitle || '');

  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (!user) return;
    if (!name.trim()) {
      setError('Add your name.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const res = await api.put(`/auth/users/${user.id}`, { name: name.trim(), jobTitle: jobTitle.trim() || null });
      updateUser({ ...user, ...res.data });
      toast('Profile saved.');
    } catch (err) {
      setError(errorText(err, "Your profile didn't save. Try again."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Section title="Profile" id={`${ids}-h`}>
      <form className="sa-settings-form" onSubmit={save} noValidate>
        <div>
          <label htmlFor={`${ids}-name`} className="sa-label">Name</label>
          <input id={`${ids}-name`} className="sa-input" value={name} maxLength={120} autoComplete="name" onChange={(e) => setName(e.target.value)} />
        </div>
        <div>
          <label htmlFor={`${ids}-job`} className="sa-label">Job title <span className="sa-optional">(optional)</span></label>
          <input id={`${ids}-job`} className="sa-input" value={jobTitle} maxLength={120} autoComplete="organization-title" onChange={(e) => setJobTitle(e.target.value)} />
        </div>
        {error && <p className="sa-form-error" role="alert">{error}</p>}
        <button type="submit" className="sa-btn is-dark" disabled={busy || !changed}>{busy ? 'Saving…' : 'Save profile'}</button>
      </form>
    </Section>
  );
}

type Prefs = { timezone: string | null; weeklyPrompts: boolean; devices: number };

function NotificationsSection() {
  const ids = useId();
  const { toast } = useStaff();
  const push = usePush();
  const [prefs, setPrefs] = useState<Prefs | null>(null);
  const [failed, setFailed] = useState(false);
  const [saving, setSaving] = useState('');
  const [error, setError] = useState('');
  const zones = useMemo(allZones, []);
  const detected = browserZone();

  useEffect(() => {
    api.get('/notifications/preferences').then((res) => setPrefs(res.data)).catch(() => setFailed(true));
  }, [push.status]);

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

  const zone = prefs?.timezone || '';
  const zoneOptions = zones.length ? zones : [zone, detected, 'Africa/Lagos', 'Europe/London', 'UTC'].filter(Boolean);
  const pushText: Record<string, string> = {
    checking: 'Checking this device…',
    unsupported: "This browser can't show notifications. Try Chrome, Edge, Firefox or Safari.",
    'needs-install': 'On iPhone and iPad, add Apraizal to your Home Screen first (below), then turn notifications on from the app.',
    unavailable: "Notifications aren't set up on the server yet.",
    denied: 'Notifications are blocked for this site. Allow them in your browser settings, then come back here.',
    off: 'Get a notification when a task is assigned, verified or returned, and for your Monday and Friday prompts.',
    on: "You'll get notifications on this device.",
  };

  return (
    <Section title="Notifications" id={`${ids}-h`}>
      <div className="sa-setting-row">
        <div>
          <p className="sa-setting-title">On this device</p>
          <p className="sa-help">{pushText[push.status]}</p>
          {prefs && prefs.devices > 0 && <p className="sa-help">Turned on for {prefs.devices === 1 ? '1 device' : `${prefs.devices} devices`}.</p>}
        </div>
        {(push.status === 'on' || push.status === 'off') && (
          <button type="button" className={`sa-btn is-small${push.status === 'off' ? ' is-dark' : ''}`} disabled={push.busy} onClick={push.status === 'on' ? push.disable : push.enable}>
            {push.busy ? 'Working…' : push.status === 'on' ? 'Turn off' : 'Turn on'}
          </button>
        )}
      </div>
      {push.error && <p className="sa-form-error" role="alert">{push.error}</p>}

      {failed ? (
        <p className="sa-form-error" role="alert">We couldn't load your notification settings. Reload the page to try again.</p>
      ) : !prefs ? (
        <p className="sa-help" role="status">Loading…</p>
      ) : (
        <>
          <label className="sa-switch sa-setting-switch">
            <input
              type="checkbox" checked={prefs.weeklyPrompts} disabled={saving === 'prompts'}
              onChange={(e) => patch({ weeklyPrompts: e.target.checked }, 'prompts', e.target.checked ? 'Weekly prompts on.' : 'Weekly prompts off.')}
            />
            <span className="sa-switch-track" aria-hidden />
            <span>
              <span className="sa-switch-label">Monday and Friday prompts</span>
              <span className="sa-switch-sub">A Monday morning nudge to plan your week, and a Friday evening one to mark what you did.</span>
            </span>
          </label>
          <div>
            <label htmlFor={`${ids}-tz`} className="sa-label">Time zone</label>
            <select
              id={`${ids}-tz`} className="sa-input" value={zone} disabled={saving === 'tz'}
              onChange={(e) => patch({ timezone: e.target.value }, 'tz', 'Time zone saved.')}
            >
              {!zone && <option value="">Africa/Lagos (default)</option>}
              {zoneOptions.map((z) => <option key={z} value={z}>{z.replace(/_/g, ' ')}</option>)}
            </select>
            <p className="sa-help">Prompts arrive at 8:30 am on Monday and 4:30 pm on Friday in this time zone.</p>
            {detected && detected !== zone && (
              <button type="button" className="sa-linkbtn is-inline" onClick={() => patch({ timezone: detected }, 'tz', 'Time zone saved.')}>
                Use this device's time zone ({detected.replace(/_/g, ' ')})
              </button>
            )}
          </div>
        </>
      )}
      {error && <p className="sa-form-error" role="alert">{error}</p>}
    </Section>
  );
}

function PasswordSection() {
  const ids = useId();
  const { toast } = useStaff();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!current || !next) return setError('Fill in your current and new password.');
    if (next.length < 8) return setError('Use at least 8 characters for the new password.');
    if (next !== confirm) return setError("The new passwords don't match.");
    if (next === current) return setError('Choose a password different from your current one.');
    setBusy(true);
    setError('');
    try {
      await api.post('/auth/change-password', { currentPassword: current, newPassword: next });
      setCurrent('');
      setNext('');
      setConfirm('');
      toast('Password changed.');
    } catch (err) {
      const status = (err as { response?: { status?: number } })?.response?.status;
      setError(status === 401 ? 'Your current password is not right.' : errorText(err, "Your password didn't change. Try again."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Section title="Password" id={`${ids}-h`}>
      <form className="sa-settings-form" onSubmit={submit} noValidate>
        <div>
          <label htmlFor={`${ids}-cur`} className="sa-label">Current password</label>
          <input id={`${ids}-cur`} type="password" className="sa-input" value={current} autoComplete="current-password" onChange={(e) => setCurrent(e.target.value)} />
        </div>
        <div>
          <label htmlFor={`${ids}-new`} className="sa-label">New password</label>
          <input id={`${ids}-new`} type="password" className="sa-input" value={next} autoComplete="new-password" onChange={(e) => setNext(e.target.value)} aria-describedby={`${ids}-hint`} />
          <p id={`${ids}-hint`} className="sa-help">At least 8 characters.</p>
        </div>
        <div>
          <label htmlFor={`${ids}-conf`} className="sa-label">Confirm new password</label>
          <input id={`${ids}-conf`} type="password" className="sa-input" value={confirm} autoComplete="new-password" onChange={(e) => setConfirm(e.target.value)} />
        </div>
        {error && <p className="sa-form-error" role="alert">{error}</p>}
        <button type="submit" className="sa-btn is-dark" disabled={busy}>{busy ? 'Changing…' : 'Change password'}</button>
      </form>
    </Section>
  );
}

function AppSection() {
  const ids = useId();
  const app = useInstall();
  const [result, setResult] = useState('');
  return (
    <Section title="Get the app" id={`${ids}-h`}>
      {app.installed ? (
        <p className="sa-help">You're using the installed app.</p>
      ) : app.canPrompt ? (
        <>
          <p className="sa-help">Install Apraizal on this phone or computer for quick access and reminders.</p>
          <button type="button" className="sa-btn is-dark" onClick={async () => setResult((await app.install()) === 'accepted' ? 'Installed. Open Apraizal from your home screen or apps.' : '')}>
            Install Apraizal
          </button>
        </>
      ) : app.needsIosSteps ? (
        <p className="sa-help">In Safari, tap the Share button, then <strong>Add to Home Screen</strong>. Open Apraizal from there to get notifications.</p>
      ) : (
        <p className="sa-help">Open this page in Chrome or Edge to install it, or use your browser's menu: <strong>Install app</strong> or <strong>Add to Home Screen</strong>.</p>
      )}
      {result && <p className="sa-added" role="status">{result}</p>}
    </Section>
  );
}
