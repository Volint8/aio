import { createContext, useContext } from 'react';
import type { ServerTask } from './taskModel';

export type StaffOrg = {
  id: string;
  name: string;
  userRole: string;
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

export type StaffContextValue = {
  status: StaffStatus;
  error: string;
  org: StaffOrg | null;
  tasks: ServerTask[];
  tasksLoaded: boolean;
  notifications: StaffNotification[];
  /** Today's date in the person's time zone, YYYY-MM-DD. Moves on at midnight. */
  today: string;
  reload: () => void;
  refreshTasks: () => Promise<void>;
  refreshNotifications: () => Promise<void>;
  setNotifications: (next: StaffNotification[]) => void;
  toast: (message: string) => void;
};

export const StaffContext = createContext<StaffContextValue | null>(null);

export function useStaff(): StaffContextValue {
  const value = useContext(StaffContext);
  if (!value) throw new Error('useStaff must be used inside <StaffProvider>');
  return value;
}
