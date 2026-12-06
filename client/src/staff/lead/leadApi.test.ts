import { describe, expect, it } from 'vitest';
import { teamFromApi } from './leadApi';
import { teamsOf } from './leadModel';

describe('teams from the API', () => {
  // What GET /orgs/:id/teams sends: members flat, the lead only as leadUser.
  const apiTeam = {
    id: 'ops', name: 'Operations', leadUser: { id: 'chi', name: 'Chinedu Eze', email: 'chi@x.co' },
    stats: { pending: 0 },
    members: [
      { id: 'chi', userId: 'chi', name: 'Chinedu Eze', email: 'chi@x.co', role: 'TEAM_LEAD' },
      { id: 'tolu', userId: 'tolu', name: 'Tolu', email: 'tolu@x.co', role: 'MEMBER' },
    ],
  };

  it('reads flat members and the lead without breaking the team summary', () => {
    const team = teamFromApi(apiTeam as never);
    expect(team.leadUserId).toBe('chi');
    expect(team.members.map((m) => m.organizationMember.userId)).toEqual(['chi', 'tolu']);
    expect(teamsOf([team])[0]).toMatchObject({ leadId: 'chi', leadName: 'Chinedu Eze', peopleIds: ['chi', 'tolu'] });
  });

  it('copes with a team with no lead or no members', () => {
    const team = teamFromApi({ id: 't', name: 'T', leadUser: null, members: null } as never);
    expect(team).toMatchObject({ leadUserId: null, members: [] });
    expect(teamsOf([team])[0].peopleIds).toEqual([]);
  });

  it('keeps members already in the nested shape', () => {
    const nested = { organizationMember: { userId: 'kemi', role: 'MEMBER', user: { id: 'kemi', name: 'Kemi', email: '' } } };
    expect(teamFromApi({ id: 't', name: 'T', leadUserId: 'x', leadUser: null, members: [nested] } as never).members).toEqual([nested]);
  });
});
