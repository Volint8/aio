import { Navigate, Outlet } from 'react-router-dom';
import StaffProvider from './StaffProvider';
import StaffLayout from './StaffLayout';
import { useStaff } from './staffContext';
import { isStaffRole, staffAppEnabled } from './config';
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
  // Admins and team leads keep the full dashboard until their own screens are designed.
  if (!isStaffRole(org.userRole) || !staffAppEnabled()) return <Navigate to="/dashboard" replace />;

  return (
    <StaffLayout>
      <Outlet />
    </StaffLayout>
  );
}

/** The staff app (Concept A): Home, Tasks, Goals, Review and Settings for team members. */
export default function StaffApp() {
  return (
    <div className="sa">
      <StaffProvider>
        <StaffGate />
      </StaffProvider>
    </div>
  );
}
