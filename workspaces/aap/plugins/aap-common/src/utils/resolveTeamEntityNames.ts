import { toOrgEntityName, toTeamEntityName } from './nameFormatting';
import type { Organization, Team } from '../types';

type OrganizationGroups = {
  organization: Pick<Organization, 'id' | 'name'>;
  teams: Pick<Team, 'id' | 'name'>[];
};

/**
 * Keep legacy identities except teams whose slugs collide with an organization.
 * All callers must supply the same identity-publishing organization scope.
 * The reserved dot in collision names cannot be produced by legacy sanitization,
 * so adding or renaming another group cannot take a published team reference.
 */
export function resolveTeamEntityNames(
  organizations: OrganizationGroups[],
  multiOrgEnabled: boolean,
  identityOrganizations: readonly string[],
): Map<number, string> {
  const organizationNames = new Set(
    multiOrgEnabled
      ? []
      : identityOrganizations.map(name => toOrgEntityName(name, 0)),
  );
  const names = new Map<number, string>();
  for (const { organization, teams } of organizations) {
    for (const team of teams) {
      const name = toTeamEntityName(team.name, team.id, {
        multiOrgEnabled,
        orgId: organization.id,
      });
      if (!multiOrgEnabled && organizationNames.has(name)) {
        if (!Number.isSafeInteger(team.id) || team.id < 1) {
          throw new Error(
            'A colliding AAP team requires a stable positive numeric ID',
          );
        }
        names.set(team.id, `aap.team-${team.id}`);
      } else {
        names.set(team.id, name);
      }
    }
  }
  return names;
}
