import {
  toOrgEntityName,
  toTeamEntityName,
  toSourceNamespace,
} from './nameFormatting';
import type { Organization, Team } from '../types';

type OrganizationGroups = {
  organization: Pick<Organization, 'id' | 'name'>;
  teams: Pick<Team, 'id' | 'name'>[];
};

/** Keep legacy identities except teams that would overwrite an organization. */
export function resolveTeamEntityNames(
  organizations: OrganizationGroups[],
  multiOrgEnabled: boolean,
): Map<number, string> {
  const organizationNames = new Set<string>();
  const teams = organizations.flatMap(({ organization, teams: orgTeams }) => {
    const identity = { multiOrgEnabled, orgId: organization.id };
    const namespace = toSourceNamespace(organization.name, 'aap', identity);
    organizationNames.add(
      `${namespace}/${toOrgEntityName(
        organization.name,
        organization.id,
        identity,
      )}`,
    );
    return orgTeams.map(team => ({
      team,
      namespace,
      identity,
      name: toTeamEntityName(team.name, team.id, identity),
    }));
  });
  // Reserve existing names so fixing one collision cannot overwrite another group.
  const reservedNames = new Set([
    ...organizationNames,
    ...teams.map(({ namespace, name }) => `${namespace}/${name}`),
  ]);
  const names = new Map<number, string>();
  for (const { team, namespace, identity, name } of [...teams].sort(
    (a, b) => a.team.id - b.team.id,
  )) {
    if (names.has(team.id)) continue;
    if (!organizationNames.has(`${namespace}/${name}`)) {
      names.set(team.id, name);
      continue;
    }
    const base = toTeamEntityName(team.name, team.id, {
      ...identity,
      multiOrgEnabled: true,
    });
    let resolved = base;
    let suffix = 2;
    while (reservedNames.has(`${namespace}/${resolved}`)) {
      resolved = `${base}-${suffix++}`;
    }
    reservedNames.add(`${namespace}/${resolved}`);
    names.set(team.id, resolved);
  }
  return names;
}
