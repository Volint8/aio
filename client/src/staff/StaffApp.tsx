import { Outlet } from 'react-router-dom';
import StaffProvider from './StaffProvider';
import StaffLayout from './StaffLayout';
import { useStaff } from './staffContext';
import './staff.css';

function StaffGate() {
  const { status, error, org, reload } = useStaff();

  if (status === 'loading') {
    return <div className="sa-loading" role="status">Loading your work…</div>;
  }
  if (status === 'error') {
    return (
      <div className="sa-error" role="alert">
        <p>{error}</p>
        <button type="button" className="sa-btn is-dark" onClick={reload}>Try again</button>
      </div>
    );
  }
  if (status === 'no-org' || !org) {
    return (
      <div className="sa-error" role="alert">
        <p>You're not part of an organisation yet. Ask your admin to invite you, then sign in again.</p>
      </div>
    );
  }
  return (
    <StaffLayout>
      <Outlet />
    </StaffLayout>
  );
}

/** The Classic app for team members, team leads and admins. Each sees the screens for their role. */
export default function StaffApp() {
  return (
    <div className="sa">
      <StaffProvider>
        <StaffGate />
      </StaffProvider>
    </div>
  );
}
