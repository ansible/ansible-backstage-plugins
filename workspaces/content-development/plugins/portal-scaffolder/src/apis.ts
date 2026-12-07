import {
  ApiFactory,
  createApiFactory,
  DiscoveryApi,
  FetchApi,
  discoveryApiRef,
  createApiRef,
  fetchApiRef,
} from '@backstage/core-plugin-api';
import {
  rhAapAuthApiRef,
  type AapAuthApi as AapAuthApiType,
} from '@ansible/portal-extension-api';
import type { UserJobTemplate } from '@ansible/portal-scaffolder-common';
import { AuthenticationError } from '@backstage/errors';
import { fetchCatalogAapSyncStatus } from '@ansible/portal-plugin-sdk';

export type { UserJobTemplate } from '@ansible/portal-scaffolder-common';

export interface AnsibleApi {
  syncTemplates(): Promise<boolean>;
  syncOrgsUsersTeam(): Promise<boolean>;
  getUserJobTemplates(): Promise<{ items: UserJobTemplate[] }>;
  getSyncStatus(): Promise<{
    aap: {
      orgsUsersTeams: {
        lastSync: string | null;
        syncInProgress: boolean;
      };
      jobTemplates: {
        lastSync: string | null;
        syncInProgress: boolean;
      };
    };
  }>;
}

export const ansibleApiRef = createApiRef<AnsibleApi>({
  id: 'ansible',
});

export class AnsibleApiClient implements AnsibleApi {
  private readonly discoveryApi: DiscoveryApi;
  private readonly fetchApi: FetchApi;
  private readonly rhaapAuthApi: AapAuthApiType;

  constructor(options: {
    discoveryApi: DiscoveryApi;
    fetchApi: FetchApi;
    rhaapAuthApi: AapAuthApiType;
  }) {
    this.discoveryApi = options.discoveryApi;
    this.fetchApi = options.fetchApi;
    this.rhaapAuthApi = options.rhaapAuthApi;
  }

  private async triggerSync(endpoint: string): Promise<boolean> {
    const baseUrl = await this.discoveryApi.getBaseUrl('catalog');
    try {
      const response = await this.fetchApi.fetch(`${baseUrl}${endpoint}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
      });
      const data = await response.json();
      return (
        data.status === 'sync_started' || data.status === 'already_syncing'
      );
    } catch {
      return false;
    }
  }

  async syncTemplates(): Promise<boolean> {
    return this.triggerSync('/ansible/sync/from-aap/job_templates');
  }

  async syncOrgsUsersTeam(): Promise<boolean> {
    return this.triggerSync('/ansible/sync/from-aap/orgs_users_teams');
  }

  async getUserJobTemplates(): Promise<{ items: UserJobTemplate[] }> {
    const baseUrl = await this.discoveryApi.getBaseUrl('auth');
    let accessToken: string | undefined;
    try {
      accessToken = (await this.rhaapAuthApi.getAccessToken())?.trim();
    } catch (error) {
      if (error instanceof Error && error.message.includes('invalid_grant')) {
        throw new AuthenticationError(
          'Your AAP sign-in session expired. Sign out and sign in again.',
        );
      }
      throw error;
    }
    if (!accessToken) {
      throw new AuthenticationError(
        'Your AAP sign-in session expired. Sign out and sign in again.',
      );
    }

    const response = await this.fetchApi.fetch(
      `${baseUrl}/rhaap/user-job-templates`,
      {
        credentials: 'include',
        headers: { 'X-RHAAP-Access-Token': accessToken },
      },
    );
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      const rawMessage =
        typeof data.error === 'string'
          ? data.error
          : `Request failed (${response.status})`;
      const message = rawMessage.includes('invalid_grant')
        ? 'Your AAP sign-in session expired. Sign out and sign in again.'
        : rawMessage;
      if (response.status === 401 || rawMessage.includes('invalid_grant')) {
        throw new AuthenticationError(message);
      }
      throw new Error(message);
    }
    return data as { items: UserJobTemplate[] };
  }

  async getSyncStatus(): Promise<{
    aap: {
      orgsUsersTeams: {
        lastSync: string | null;
        syncInProgress: boolean;
      };
      jobTemplates: {
        lastSync: string | null;
        syncInProgress: boolean;
      };
    };
  }> {
    const baseUrl = await this.discoveryApi.getBaseUrl('catalog');
    try {
      const data = await fetchCatalogAapSyncStatus(baseUrl, this.fetchApi);
      if (data?.aap) {
        return data;
      }
    } catch {
      /* fall through to defaults */
    }
    return {
      aap: {
        orgsUsersTeams: { lastSync: null, syncInProgress: false },
        jobTemplates: { lastSync: null, syncInProgress: false },
      },
    };
  }
}

export const AAPApis: ApiFactory<
  AnsibleApi,
  AnsibleApiClient,
  {
    discoveryApi: DiscoveryApi;
    fetchApi: FetchApi;
    rhaapAuthApi: AapAuthApiType;
  }
> = createApiFactory({
  api: ansibleApiRef,
  deps: {
    discoveryApi: discoveryApiRef,
    fetchApi: fetchApiRef,
    rhaapAuthApi: rhAapAuthApiRef,
  },
  factory: ({ discoveryApi, fetchApi, rhaapAuthApi }) =>
    new AnsibleApiClient({ discoveryApi, fetchApi, rhaapAuthApi }),
});
