-- A team's lead must have the Team lead role. Some leads were set back to member by the Suite's
-- role sync while still leading teams, which made those teams impossible to save. They stop leading.
UPDATE "Team" t
SET "leadUserId" = NULL
WHERE t."leadUserId" IS NOT NULL
  AND NOT EXISTS (
    SELECT 1 FROM "OrganizationMember" m
    WHERE m."organizationId" = t."organizationId"
      AND m."userId" = t."leadUserId"
      AND m."role" = 'TEAM_LEAD'
  );
