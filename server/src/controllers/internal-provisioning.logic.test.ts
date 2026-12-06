import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mapRoleToOrgRole, syncedOrgRole } from './internal-provisioning.logic';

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
