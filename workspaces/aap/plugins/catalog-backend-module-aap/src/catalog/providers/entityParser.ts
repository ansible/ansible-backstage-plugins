import {
  ANNOTATION_LOCATION,
  ANNOTATION_ORIGIN_LOCATION,
  type Entity,
} from '@backstage/catalog-model';
import {
  toOrgEntityName,
  toTeamEntityName,
  toUserEntityName,
  type Organization,
  type Team,
  type User,
  type IJobTemplate,
  type ISurvey,
  type InstanceGroup,
  type CatalogEntityIdentityOptions,
} from '@ansible/aap-common';

import { generateTemplate } from './dynamicJobTemplate';

function normalizeBaseUrl(baseUrl: string): string {
  return baseUrl.replaceAll(/\/$/g, '');
}

export function organizationParser(options: {
  baseUrl: string;
  nameSpace: string;
  org: Organization;
  orgMembers: string[];
  teams: string[];
  orgName?: string;
  identity?: CatalogEntityIdentityOptions;
}): Entity {
  const { baseUrl, org, nameSpace, orgMembers, teams, orgName } = options;
  const normalizedBaseUrl = normalizeBaseUrl(baseUrl);
  return {
    apiVersion: 'backstage.io/v1alpha1',
    kind: 'Group',
    metadata: {
      namespace: nameSpace,
      name: toOrgEntityName(org.name, org.id, options.identity),
      title: `Org: ${org.name}`,
      annotations: {
        [ANNOTATION_LOCATION]: `url:${normalizedBaseUrl}/access/organizations/${org.id}/details`,
        [ANNOTATION_ORIGIN_LOCATION]: `url:${normalizedBaseUrl}/access/organizations/${org.id}/details`,
        'ansible.com/aap-org-id': String(org.id),
        ...(orgName && { 'ansible.com/organization': orgName }),
      },
    },
    spec: {
      type: 'organization',
      profile: {
        displayName: `Org: ${org.name}`,
        description: `Organization: ${org.name}`,
      },
      children: teams,
      members: orgMembers,
    },
  };
}

export function teamParser(options: {
  baseUrl: string;
  nameSpace: string;
  team: Team;
  teamMembers: string[];
  orgName?: string;
  orgGroupName?: string;
  entityName?: string;
  identity?: CatalogEntityIdentityOptions;
}): Entity {
  const { baseUrl, team, nameSpace, teamMembers, orgName, orgGroupName } =
    options;
  const normalizedBaseUrl = normalizeBaseUrl(baseUrl);
  const title = orgName ? `${team.name} (${orgName})` : team.name;
  return {
    apiVersion: 'backstage.io/v1alpha1',
    kind: 'Group',
    metadata: {
      namespace: nameSpace,
      name:
        options.entityName ??
        toTeamEntityName(team.name, team.id, options.identity),
      title: title,
      description: team.description,
      annotations: {
        [ANNOTATION_LOCATION]: `url:${normalizedBaseUrl}/access/teams/${team.id}/details`,
        [ANNOTATION_ORIGIN_LOCATION]: `url:${normalizedBaseUrl}/access/teams/${team.id}/details`,
        'ansible.com/aap-team-id': String(team.id),
        ...(orgName && { 'ansible.com/organization': orgName }),
      },
    },
    spec: {
      type: 'team',
      profile: {
        displayName: `Team: ${title}`,
        description: `Team: ${title}`,
      },
      ...(orgGroupName && { parent: orgGroupName }),
      children: [],
      members: teamMembers,
    },
  };
}

export function userParser(options: {
  baseUrl: string;
  nameSpace: string;
  user: User;
  groupMemberships: string[];
  orgNames?: string[];
  identity?: CatalogEntityIdentityOptions;
}): Entity {
  const { baseUrl, user, nameSpace, groupMemberships, orgNames, identity } =
    options;
  const normalizedBaseUrl = normalizeBaseUrl(baseUrl);

  // Add aap-admins group for superusers (this should always be included)
  const finalGroupMemberships = [...groupMemberships];
  if (user.is_superuser === true) {
    finalGroupMemberships.push('group:default/aap-admins');
  }

  const displayName = [user.first_name, user.last_name]
    .filter(Boolean)
    .join(' ');
  const name = displayName
    ? `${displayName} (${user.username})`
    : user.username;

  const annotations: Record<string, string> = {
    [ANNOTATION_LOCATION]: `url:${normalizedBaseUrl}/access/users/${user.id}/details`,
    [ANNOTATION_ORIGIN_LOCATION]: `url:${normalizedBaseUrl}/access/users/${user.id}/details`,
    'ansible.com/aap-username': user.username,
    ...(identity?.multiOrgEnabled && {
      'ansible.com/aap-user-id': String(user.id),
    }),
  };

  // Add RBAC-relevant annotations
  if (user.is_superuser !== undefined) {
    annotations['aap.platform/is_superuser'] = String(user.is_superuser);
  }
  if (orgNames && orgNames.length > 0) {
    annotations['ansible.com/organizations'] = orgNames.join(',');
  }

  return {
    apiVersion: 'backstage.io/v1alpha1',
    kind: 'User',
    metadata: {
      namespace: nameSpace,
      name: toUserEntityName(user.username, user.id, identity),
      title: name,
      annotations,
    },
    spec: {
      profile: {
        username: user.username,
        displayName: name,
        email: user?.email ? user.email : ' ',
      },
      memberOf: finalGroupMemberships,
    },
  };
}

export const aapJobTemplateParser = (options: {
  baseUrl: string;
  nameSpace: string;
  job: IJobTemplate;
  survey: ISurvey | null;
  instanceGroup: InstanceGroup[];
  orgName?: string;
  ownerOrgName?: string;
  identity?: CatalogEntityIdentityOptions;
}): Entity => {
  return generateTemplate(options);
};
