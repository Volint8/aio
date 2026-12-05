import { Route } from 'react-router-dom';
import Dashboard from './pages/Dashboard';
import Tracker from './pages/Tracker';
import TaskPage from './pages/TaskPage';
import Okrs from './pages/Okrs';
import PlanWeek from './pages/PlanWeek';
import WrapUp from './pages/WrapUp';
import SelfReview from './pages/SelfReview';
import Settings from './pages/Settings';

/** The staff app's screens. Mounted inside <StaffApp /> by App.tsx. Notification links point at these paths. */
export const staffRoutes = (
  <>
    <Route path="/home" element={<Dashboard />} />
    <Route path="/tasks" element={<Tracker />} />
    <Route path="/tasks/plan" element={<PlanWeek />} />
    <Route path="/tasks/wrap-up" element={<WrapUp />} />
    <Route path="/tasks/:taskId" element={<TaskPage />} />
    <Route path="/goals" element={<Okrs />} />
    <Route path="/review" element={<SelfReview />} />
    <Route path="/settings" element={<Settings />} />
  </>
);
