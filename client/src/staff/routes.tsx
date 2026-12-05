import { Route } from 'react-router-dom';
import Placeholder from './pages/Placeholder';
import Home from './pages/Home';
import PlanWeek from './pages/PlanWeek';
import WrapUp from './pages/WrapUp';
import Tasks from './pages/Tasks';
import Goals from './pages/Goals';
import Review from './pages/Review';
import SelfReview from './pages/SelfReview';

/** The staff app's screens. Mounted inside <StaffApp /> by App.tsx. */
export const staffRoutes = (
  <>
    <Route path="/home" element={<Home />} />
    <Route path="/tasks" element={<Tasks />} />
    <Route path="/tasks/new" element={<Tasks mode="new" />} />
    <Route path="/tasks/plan" element={<PlanWeek />} />
    <Route path="/tasks/wrap-up" element={<WrapUp />} />
    <Route path="/tasks/:taskId" element={<Tasks />} />
    <Route path="/tasks/:taskId/edit" element={<Tasks mode="edit" />} />
    <Route path="/goals" element={<Goals />} />
    <Route path="/review" element={<Review />} />
    <Route path="/review/self" element={<SelfReview />} />
    <Route path="/settings" element={<Placeholder title="Profile & settings" />} />
  </>
);
