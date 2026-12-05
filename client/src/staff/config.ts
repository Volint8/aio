/** Only team members use the staff app for now; admins and team leads keep the dashboard. */
export const isStaffRole = (role: string | null | undefined) => (role || '').toUpperCase() === 'MEMBER';

/**
 * When true, team members are sent from the old dashboard to the staff app.
 * Stays false until every staff screen is built, so nobody lands on an unfinished page.
 */
export const STAFF_APP_LIVE = false;
