import { usePush } from '../../pwa/push';

/** The dashboard's version of the staff app's offer: turn on notifications for this device. */
export default function DevicePushOffer() {
  const { status, busy, error, enable } = usePush();
  if (status !== 'off' && status !== 'needs-install') return null;
  return (
    <div
      style={{
        display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '10px', padding: '12px 16px',
        background: 'var(--color-fog)', borderBottom: '1px solid var(--color-line)',
      }}
    >
      <p style={{ flex: '1 1 180px', margin: 0, fontSize: '0.85em', lineHeight: 1.4, color: 'var(--color-ink)' }}>
        {status === 'off'
          ? 'Get these on this device too, even when Apraizal is closed.'
          : 'To get notifications on iPhone or iPad, add Apraizal to your Home Screen: tap Share, then Add to Home Screen.'}
      </p>
      {status === 'off' && (
        <button type="button" className="btn btn-primary" onClick={enable} disabled={busy} style={{ padding: '6px 14px', fontSize: '0.85em' }}>
          {busy ? 'Turning on…' : 'Turn on'}
        </button>
      )}
      {error && <p role="alert" style={{ flexBasis: '100%', margin: 0, fontSize: '0.8em', color: 'var(--color-vermilion)' }}>{error}</p>}
    </div>
  );
}
