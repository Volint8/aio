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

/**
 * The department the Suite sent: undefined when it sent none (an older Suite, so leave teams alone), null when the person
 * has no department, otherwise the name with its spaces tidied.
 */
export const parseDepartment = (value: unknown): string | null | undefined => {
  if (value === undefined) return undefined;
  if (value === null) return null;
  if (typeof value !== 'string') throw new Error('Invalid department');
  const name = value.trim().replace(/\s+/g, ' ');
  if (name.length > 120) throw new Error('Invalid department');
  return name || null;
};

/** The primary team after the Suite moves someone from one department team to another (or out of all of them). */
export const nextPrimaryTeam = (primaryTeamId: string | null, oldSuiteTeamId: string | null, newSuiteTeamId: string | null) =>
  primaryTeamId === null || primaryTeamId === oldSuiteTeamId ? newSuiteTeamId : primaryTeamId;

export type SuiteProfile = { name?: string; jobTitle?: string | null; email?: string };

/**
 * The profile details the Suite sent with a sync. Anything it didn't send is left out, so it stays as it is here.
 * A blank job title clears it; a malformed email is ignored rather than failing the whole sync.
 */
export const suiteProfile = (body: Record<string, unknown>): SuiteProfile => {
  const text = (value: unknown) => (typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : undefined);
  const out: SuiteProfile = {};
  const first = text(body.firstName);
  const last = text(body.lastName);
  if (first) out.name = `${first} ${last || ''}`.trim().slice(0, 200);
  if (body.jobTitle === null) out.jobTitle = null;
  else if (typeof body.jobTitle === 'string') out.jobTitle = text(body.jobTitle)?.slice(0, 120) || null;
  const email = text(body.email)?.toLowerCase();
  if (email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) out.email = email;
  return out;
};
