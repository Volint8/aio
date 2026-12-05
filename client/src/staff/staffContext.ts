import { createContext, useContext } from 'react';
import type { ServerTask } from './taskModel';

export type StaffOrg = {
  id: string;
  name: string;
  userRole: string;
  cycleStart?: string | null;
  cycleEnd?: string | null;
  reviewDue?: string | null;
  members?: Array<{
    userId: string;
    role: string;
    user?: { id: string; name: string | null; email: string; jobTitle?: string | null } | null;
    [key: string]: unknown;
  }>;
};

export type StaffNotification = {
  id: string;
  message: string;
  type: string;
  isRead: boolean;
  createdAt: string;
  link?: string | null;
  sender?: { name: string | null; email: string } | null;
};

export type StaffStatus = 'loading' | 'ready' | 'no-org' | 'error';

/** Which version of the app someone sees: a team member, a team lead or an organisation admin. */
export type StaffRole = 'member' | 'lead' | 'admin';
export const roleOf = (userRole: string | null | undefined): StaffRole => {
  const role = (userRole || '').toUpperCase();
  return role === 'ADMIN' ? 'admin' : role === 'TEAM_LEAD' ? 'lead' : 'member';
};

export type StaffContextValue = {
  status: StaffStatus;
  error: string;
  org: StaffOrg | null;
  role: StaffRole;
  /** The person's own tasks and the ones they support. */
  tasks: ServerTask[];
  /** Every task the person can see: their team's for a lead, the whole organisation's for an admin. */
  allTasks: ServerTask[];
  tasksLoaded: boolean;
  notifications: StaffNotification[];
  /** Today's date in the person's time zone, YYYY-MM-DD. Moves on at midnight. */
  today: string;
  reload: () => void;
  refreshTasks: () => Promise<void>;
  refreshNotifications: () => Promise<void>;
  refreshOrg: () => Promise<void>;
  setNotifications: (next: StaffNotification[]) => void;
  toast: (message: string) => void;
};

export const StaffContext = createContext<StaffContextValue | null>(null);

export function useStaff(): StaffContextValue {
  const value = useContext(StaffContext);
  if (!value) throw new Error('useStaff must be used inside <StaffProvider>');
  return value;
}
