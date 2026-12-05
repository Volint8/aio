/** Only team members use the staff app for now; admins and team leads keep the dashboard. */
export const isStaffRole = (role: string | null | undefined) => (role || '').toUpperCase() === 'MEMBER';

/**
 * When true, team members are sent from the old dashboard to the staff app.
 * Stays false until every staff screen is built, so nobody lands on an unfinished page.
 */
export const STAFF_APP_LIVE = false;

const PREVIEW_KEY = 'apraizal.staffPreview';

/** The staff app opens when it is live, in development, or for someone who turned on the preview. */
export const staffAppEnabled = () => {
  if (STAFF_APP_LIVE || import.meta.env.DEV) return true;
  try {
    return localStorage.getItem(PREVIEW_KEY) === '1';
  } catch {
    return false;
  }
};

const STAFF_PATHS = ['/home', '/tasks', '/goals', '/review', '/settings'];
const isStaffPath = (path: string) => STAFF_PATHS.some((p) => path === p || path.startsWith(`${p}/`) || path.startsWith(`${p}?`));

/** Where a notification link should take someone. Staff pages fall back to the dashboard until the staff app is on. */
export const resolveAppLink = (link: string | null | undefined): string | null => {
  if (!link || !link.startsWith('/') || link.startsWith('//') || link.includes('\\')) return null;
  if (isStaffPath(link) && !staffAppEnabled()) return '/dashboard';
  return link;
};
