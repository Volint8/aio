/**
 * Where a notification link should take someone. Only paths inside the app are followed, so a link can never open
 * another site. Old links to the dashboard open the Classic dashboard.
 */
export const resolveAppLink = (link: string | null | undefined): string | null => {
  if (!link || !link.startsWith('/') || link.startsWith('//') || link.includes('\\')) return null;
  if (link === '/dashboard' || link.startsWith('/dashboard?')) return '/home';
  return link;
};
