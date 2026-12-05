import { useEffect, useState, type ReactNode } from 'react';
import { Navigate } from 'react-router-dom';
import { isStaffRole, staffAppEnabled } from './config';

const memberOrg = () => {
  try {
    return isStaffRole(localStorage.getItem('selectedOrgRole')) && staffAppEnabled();
  } catch {
    return false;
  }
};

/** Team members belong in the staff app: send them there from the old dashboard, including after they switch organisation. */
export default function MemberRedirect({ children }: { children: ReactNode }) {
  const [redirect, setRedirect] = useState(memberOrg);
  useEffect(() => {
    const check = () => setRedirect(memberOrg());
    window.addEventListener('selectedOrgChanged', check);
    window.addEventListener('storage', check);
    // The dashboard stores the role once it has loaded the organisation.
    const timer = window.setInterval(check, 1000);
    return () => {
      window.removeEventListener('selectedOrgChanged', check);
      window.removeEventListener('storage', check);
      window.clearInterval(timer);
    };
  }, []);
  return redirect ? <Navigate to="/home" replace /> : <>{children}</>;
}
