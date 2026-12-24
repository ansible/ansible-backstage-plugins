/*
 * Copyright 2026 The Ansible plugin Authors
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */
import { ConfigReader, type Config } from '@backstage/config';
import {
  assertNoConflictingAapIdentityMode,
  envPublishesAapIdentity,
  getResolvedAapProvidersConfig,
  getAapIdentityOrganizations,
  isAapMultiOrgEnabled,
  legacyRootPublishesAapIdentity,
} from './aapIdentityConfig';

const identitySync = { sync: { orgsUsersTeams: {} } };

function configWithProviders(
  providers: NonNullable<ConstructorParameters<typeof ConfigReader>[0]>,
): Config {
  return new ConfigReader({ catalog: { providers } });
}

describe('AAP identity configuration shared by sign-in and membership', () => {
  it('shares the union of identity-publishing environments and excludes job-only scope', () => {
    const config = configWithProviders({
      aap: {
        first: { orgs: ['Default'], ...identitySync },
        second: { orgs: ['Engineering'], ...identitySync },
        jobs: { orgs: ['Platform'], sync: { jobTemplates: {} } },
      },
    });
    expect(getAapIdentityOrganizations(config)).toEqual([
      'default',
      'engineering',
    ]);
  });

  it('retains legacy identity-only scope when no schedules publish identities', () => {
    expect(
      getAapIdentityOrganizations(
        configWithProviders({
          rhaap: {
            development: { orgs: ['Default'] },
          },
        }),
      ),
    ).toEqual(['default']);
    expect(getAapIdentityOrganizations(new ConfigReader({}))).toEqual([]);
  });

  it('has no identity root or multi-org scope without provider configuration', () => {
    const config = new ConfigReader({});
    expect(getResolvedAapProvidersConfig(config)).toBeUndefined();
    expect(isAapMultiOrgEnabled(config)).toBe(false);
    expect(isAapMultiOrgEnabled()).toBe(false);
    expect(legacyRootPublishesAapIdentity(config)).toBe(false);
  });

  it.each([
    [{}, false],
    [identitySync, true],
    [{ sync: { orgsUsersTeams: { enabled: true } } }, true],
    [{ sync: { orgsUsersTeams: { enabled: false } } }, false],
  ])(
    'identifies whether an environment publishes identities: %j',
    (data, expected) => {
      expect(envPublishesAapIdentity(new ConfigReader(data))).toBe(expected);
    },
  );

  it('does not infer an identity publisher from a Config adapter without has()', () => {
    expect(envPublishesAapIdentity({} as Config)).toBe(false);
  });

  it('prefers an AAP identity publisher over a legacy content-only root', () => {
    const config = configWithProviders({
      aap: { identity: { ...identitySync, multiOrgEnabled: true } },
      rhaap: { content: { multiOrgEnabled: false } },
    });
    expect(getResolvedAapProvidersConfig(config)?.keys()).toEqual(['identity']);
    expect(isAapMultiOrgEnabled(config)).toBe(true);
    expect(legacyRootPublishesAapIdentity(config)).toBe(false);
  });

  it('uses legacy identities when the AAP root only configures other resources', () => {
    const config = configWithProviders({
      aap: { templates: { multiOrgEnabled: false } },
      rhaap: { identity: { ...identitySync, multiOrgEnabled: true } },
    });
    expect(getResolvedAapProvidersConfig(config)?.keys()).toEqual(['identity']);
    expect(isAapMultiOrgEnabled(config)).toBe(true);
    expect(legacyRootPublishesAapIdentity(config)).toBe(true);
  });

  it.each(['aap', 'rhaap'])(
    'retains %s fallback before identity sync is configured',
    root => {
      const config = configWithProviders({
        [root]: { development: { multiOrgEnabled: true } },
      });
      expect(getResolvedAapProvidersConfig(config)?.keys()).toEqual([
        'development',
      ]);
      expect(isAapMultiOrgEnabled(config)).toBe(true);
    },
  );

  it('ignores multi-org settings of environments with disabled identity sync', () => {
    const config = configWithProviders({
      aap: {
        identity: { ...identitySync, multiOrgEnabled: false },
        disabled: {
          multiOrgEnabled: true,
          sync: { orgsUsersTeams: { enabled: false } },
        },
      },
    });
    expect(isAapMultiOrgEnabled(config)).toBe(false);
  });

  it.each(['aap', 'rhaap'])(
    'rejects inconsistent identity modes within %s',
    root => {
      const config = configWithProviders({
        [root]: {
          first: { ...identitySync, multiOrgEnabled: true },
          second: { ...identitySync, multiOrgEnabled: false },
        },
      });
      expect(() => getResolvedAapProvidersConfig(config)).toThrow(
        `catalog.providers.${root}.second.multiOrgEnabled (false)`,
      );
    },
  );

  it('rejects split and legacy publishers with different identity modes', () => {
    const config = configWithProviders({
      aap: { first: { ...identitySync, multiOrgEnabled: true } },
      rhaap: { second: { ...identitySync, multiOrgEnabled: false } },
    });
    expect(() => isAapMultiOrgEnabled(config)).toThrow(
      'must use the same identity mode',
    );
  });

  it('accepts equivalent normalized organization sets across roots and environments', () => {
    const config = configWithProviders({
      aap: {
        first: {
          ...identitySync,
          orgs: ' Finance, Engineering, ',
          multiOrgEnabled: true,
        },
        second: { ...identitySync, orgs: ['Finance'], multiOrgEnabled: true },
      },
      rhaap: {
        identity: {
          ...identitySync,
          orgs: ['engineering', 'FINANCE'],
          multiOrgEnabled: true,
        },
      },
    });
    expect(() => assertNoConflictingAapIdentityMode(config)).not.toThrow();
    expect(getResolvedAapProvidersConfig(config)?.keys()).toEqual([
      'first',
      'second',
    ]);
  });

  it.each([undefined, [], [' ', 42]])(
    'uses the default organization for empty organization settings: %j',
    orgs => {
      const env = orgs === undefined ? identitySync : { ...identitySync, orgs };
      const config = configWithProviders({
        aap: { identity: env },
        rhaap: { identity: { ...identitySync, orgs: ['Default'] } },
      });
      expect(() => assertNoConflictingAapIdentityMode(config)).not.toThrow();
    },
  );

  it('compares only the first configured organization in single-org mode', () => {
    const config = configWithProviders({
      aap: { identity: { ...identitySync, orgs: ['Engineering', 'Finance'] } },
      rhaap: { identity: { ...identitySync, orgs: ['engineering'] } },
    });
    expect(() => assertNoConflictingAapIdentityMode(config)).not.toThrow();
    expect(isAapMultiOrgEnabled(config)).toBe(false);
  });

  it.each([
    [['Engineering,Finance'], ['Engineering', 'Finance']],
    [['Engineering'], ['Finance']],
  ])(
    'rejects different organization sets: %j versus %j',
    (aapOrgs, legacyOrgs) => {
      const config = configWithProviders({
        aap: {
          identity: { ...identitySync, orgs: aapOrgs, multiOrgEnabled: true },
        },
        rhaap: {
          identity: {
            ...identitySync,
            orgs: legacyOrgs,
            multiOrgEnabled: true,
          },
        },
      });
      expect(() => getResolvedAapProvidersConfig(config)).toThrow(
        'must use the same organization list',
      );
    },
  );
});
