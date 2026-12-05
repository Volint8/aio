import { Route } from 'react-router-dom';
import Dashboard from './pages/Dashboard';
import Tracker from './pages/Tracker';
import TaskPage from './pages/TaskPage';
import Okrs from './pages/Okrs';
import PlanWeek from './pages/PlanWeek';
import WrapUp from './pages/WrapUp';
import SelfReview from './pages/SelfReview';
import Settings from './pages/Settings';
import MyTeam from './pages/MyTeam';
import Person from './pages/Person';
import { TeamDetail, Teams } from './pages/Teams';
import Appraisals from './pages/Appraisals';
import Subscription from './pages/Subscription';
import People from './pages/People';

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
    <Route path="/team" element={<MyTeam />} />
    <Route path="/team/:personId" element={<Person />} />
    <Route path="/teams" element={<Teams />} />
    <Route path="/teams/:teamId" element={<TeamDetail />} />
    <Route path="/appraisals" element={<Appraisals />} />
    <Route path="/subscription" element={<Subscription />} />
    <Route path="/people" element={<People />} />
  </>
);
