export type OrgRole = 'ADMIN' | 'TEAM_LEAD' | 'MEMBER';

/** The Suite's role for Apraizal: admin, team_lead or member. Anything else counts as member. */
export const mapRoleToOrgRole = (role: string): OrgRole => {
  const normalized = role.trim().toLowerCase();
  if (normalized === 'admin') return 'ADMIN';
  if (normalized === 'team_lead') return 'TEAM_LEAD';
  return 'MEMBER';
};

/**
 * The role to keep after the Suite syncs someone. The Suite only knows admin and member, and it syncs on every change
 * to a person, so "member" keeps a team lead an admin chose in Apraizal. Admin, and team_lead when it is sent, still apply.
 */
export const syncedOrgRole = (current: string | null | undefined, incoming: string): OrgRole => {
  const next = mapRoleToOrgRole(incoming);
  return next === 'MEMBER' && current === 'TEAM_LEAD' ? 'TEAM_LEAD' : next;
};
