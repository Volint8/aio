export type OrgRole = 'ADMIN' | 'TEAM_LEAD' | 'MEMBER';

/** The Suite's role for Apraizal: admin, team_lead or member. Anything else counts as member. */
export const mapRoleToOrgRole = (role: string): OrgRole => {
  const normalized = role.trim().toLowerCase();
  if (normalized === 'admin') return 'ADMIN';
  if (normalized === 'team_lead') return 'TEAM_LEAD';
  return 'MEMBER';
};

/**
 * The role to keep after the Suite syncs someone. When the role was chosen in the Suite it replaces ours. Otherwise the
 * Suite is only saying "not an admin", so "member" keeps a team lead an admin chose in Apraizal.
 */
export const syncedOrgRole = (current: string | null | undefined, incoming: string, chosenInSuite = false): OrgRole => {
  const next = mapRoleToOrgRole(incoming);
  if (chosenInSuite) return next;
  return next === 'MEMBER' && current === 'TEAM_LEAD' ? 'TEAM_LEAD' : next;
};
