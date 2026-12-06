import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mapRoleToOrgRole, nextPrimaryTeam, parseDepartment, suiteProfile, syncedOrgRole } from './internal-provisioning.logic';

test('mapRoleToOrgRole: admin, team lead, and member for anything else', () => {
  assert.equal(mapRoleToOrgRole(' Admin '), 'ADMIN');
  assert.equal(mapRoleToOrgRole('team_lead'), 'TEAM_LEAD');
  assert.equal(mapRoleToOrgRole('member'), 'MEMBER');
  assert.equal(mapRoleToOrgRole('viewer'), 'MEMBER');
});

test('syncedOrgRole: a Suite "member" sync keeps a team lead', () => {
  assert.equal(syncedOrgRole('TEAM_LEAD', 'member'), 'TEAM_LEAD');
  assert.equal(syncedOrgRole('MEMBER', 'member'), 'MEMBER');
  assert.equal(syncedOrgRole(null, 'member'), 'MEMBER');
});

test('syncedOrgRole: an admin moved to member in the Suite is a member here', () => {
  assert.equal(syncedOrgRole('ADMIN', 'member'), 'MEMBER');
});

test('syncedOrgRole: team_lead and admin from the Suite always apply', () => {
  assert.equal(syncedOrgRole('MEMBER', 'team_lead'), 'TEAM_LEAD');
  assert.equal(syncedOrgRole('TEAM_LEAD', 'admin'), 'ADMIN');
});

test('syncedOrgRole: a role chosen in the Suite replaces ours, so a lead can be set back to member', () => {
  assert.equal(syncedOrgRole('TEAM_LEAD', 'member', true), 'MEMBER');
  assert.equal(syncedOrgRole('MEMBER', 'team_lead', true), 'TEAM_LEAD');
});

test('parseDepartment: none sent, cleared, or a tidied name', () => {
  assert.equal(parseDepartment(undefined), undefined);
  assert.equal(parseDepartment(null), null);
  assert.equal(parseDepartment('   '), null);
  assert.equal(parseDepartment('  Growth   and  Sales '), 'Growth and Sales');
  assert.throws(() => parseDepartment(4));
  assert.throws(() => parseDepartment('x'.repeat(121)));
});

test('nextPrimaryTeam: follows the department unless an admin chose another team', () => {
  assert.equal(nextPrimaryTeam(null, null, 'growth'), 'growth');
  assert.equal(nextPrimaryTeam('growth', 'growth', 'sales'), 'sales');
  assert.equal(nextPrimaryTeam('growth', 'growth', null), null);
  assert.equal(nextPrimaryTeam('design', 'growth', 'sales'), 'design');
});

test('suiteProfile: takes what the Suite sent and leaves out the rest', () => {
  assert.deepEqual(suiteProfile({}), {});
  assert.deepEqual(suiteProfile({ firstName: ' Joy ', lastName: ' Udoh ' }), { name: 'Joy Udoh' });
  assert.deepEqual(suiteProfile({ firstName: 'Joy' }), { name: 'Joy' });
  assert.deepEqual(suiteProfile({ lastName: 'Udoh' }), {});
  assert.deepEqual(suiteProfile({ jobTitle: '  Product   Manager ' }), { jobTitle: 'Product Manager' });
  assert.deepEqual(suiteProfile({ jobTitle: '' }), { jobTitle: null });
  assert.deepEqual(suiteProfile({ jobTitle: null }), { jobTitle: null });
  assert.deepEqual(suiteProfile({ email: ' Joy@Volint.COM ' }), { email: 'joy@volint.com' });
  assert.deepEqual(suiteProfile({ email: 'not-an-email' }), {});
});
