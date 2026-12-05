import { Route } from 'react-router-dom';
import Placeholder from './pages/Placeholder';
import Home from './pages/Home';
import PlanWeek from './pages/PlanWeek';
import WrapUp from './pages/WrapUp';

/** The staff app's screens. Mounted inside <StaffApp /> by App.tsx. */
export const staffRoutes = (
  <>
    <Route path="/home" element={<Home />} />
    <Route path="/tasks" element={<Placeholder title="My tasks" />} />
    <Route path="/tasks/new" element={<Placeholder title="New task" />} />
    <Route path="/tasks/plan" element={<PlanWeek />} />
    <Route path="/tasks/wrap-up" element={<WrapUp />} />
    <Route path="/tasks/:taskId" element={<Placeholder title="Task" />} />
    <Route path="/goals" element={<Placeholder title="My goals" />} />
    <Route path="/review" element={<Placeholder title="My review" />} />
    <Route path="/settings" element={<Placeholder title="Profile & settings" />} />
  </>
);
