import {
  ApiFactory,
  createApiFactory,
  DiscoveryApi,
  FetchApi,
  OAuthRequestApi,
  configApiRef,
  discoveryApiRef,
  oauthRequestApiRef,
  createApiRef,
  type ApiRef,
  type BackstageIdentityApi,
  type OAuthApi,
  type OpenIdConnectApi,
  type ProfileInfoApi,
  type SessionApi,
  fetchApiRef,
} from '@backstage/core-plugin-api';
import { OAuth2 } from '@backstage/core-app-api';
import { Config } from '@backstage/config';
import { AuthenticationError } from '@backstage/errors';

type CustomAuthApiRefType = OAuthApi &
  OpenIdConnectApi &
  ProfileInfoApi &
  BackstageIdentityApi &
  SessionApi;

export interface UserJobTemplate {
  id: number;
  name: string;
}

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

/** Target registry for pushing a built execution environment image. */
export type EEBuildRegistryType = 'pah' | 'custom';

export interface EEBuildRequest {
  entityRef: string;
  registryType: EEBuildRegistryType;
  /**
   * Registry URL sent for every build: PAH uses `ansible.rhaap.baseUrl` from app-config;
   * custom uses the user-entered URL.
   */
  customRegistryUrl: string;
  imageName: string;
  imageTag: string;
  verifyTls: boolean;
}

export interface EEBuildResult {
  accepted: boolean;
  /** CI/workflow run id when returned by the catalog build API (JSON `workflowId` or `workflow_id`). */
  workflowId?: string;
  /** Link to the workflow run when returned */
  workflowUrl?: string;
  /** GitLab pipeline ID when returned */
  pipelineId?: string;
  /** Link to the GitLab pipeline when returned */
  pipelineUrl?: string;
  message?: string;
}

export interface EEBuildTriggerOptions {
  scmToken: string;
  scmProvider: 'github' | 'gitlab';
}

function workflowIdFromJsonValue(raw: unknown): string | undefined {
  if (raw === undefined || raw === null) {
    return undefined;
  }
  if (typeof raw === 'string') {
    const t = raw.trim();
    return t.length > 0 ? t : undefined;
  }
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    return String(raw);
  }
  if (typeof raw === 'boolean') {
    return raw ? 'true' : 'false';
  }
  return undefined;
}

function workflowUrlFromJsonValue(raw: unknown): string | undefined {
  if (typeof raw !== 'string') {
    return undefined;
  }
  const t = raw.trim();
  return t.length > 0 ? t : undefined;
}

function userTextFromBuildJson(
  data: Record<string, unknown>,
): string | undefined {
  const fromMessage =
    typeof data.message === 'string' ? data.message.trim() : '';
  if (fromMessage.length > 0) {
    return fromMessage;
  }
  const fromError = typeof data.error === 'string' ? data.error.trim() : '';
  return fromError.length > 0 ? fromError : undefined;
}

function parseExecutionEnvironmentBuildResponse(text: string): {
  workflowId?: string;
  workflowUrl?: string;
  pipelineId?: string;
  pipelineUrl?: string;
  message?: string;
} {
  const trimmed = text.trim();
  if (!trimmed) {
    return {};
  }
  try {
    const data = JSON.parse(trimmed) as Record<string, unknown>;
    const workflowId = workflowIdFromJsonValue(
      data.workflowId ?? data.workflow_id,
    );
    const workflowUrl = workflowUrlFromJsonValue(
      data.workflowUrl ?? data.workflow_url,
    );
    const pipelineId = workflowIdFromJsonValue(
      data.pipelineId ?? data.pipeline_id,
    );
    const pipelineUrl = workflowUrlFromJsonValue(
      data.pipelineUrl ?? data.pipeline_url,
    );
    const message = userTextFromBuildJson(data);
    return { workflowId, workflowUrl, pipelineId, pipelineUrl, message };
  } catch {
    return { message: trimmed };
  }
}

export interface EEBuildApi {
  triggerBuild(
    request: EEBuildRequest,
    options: EEBuildTriggerOptions,
  ): Promise<EEBuildResult>;
}

export const eeBuildApiRef = createApiRef<EEBuildApi>({
  id: 'plugin.self-service.ee-build',
});

export const rhAapAuthApiRef: ApiRef<CustomAuthApiRefType> = createApiRef({
  id: 'ansible.auth.rhaap',
});

type AAPAuthApiFactoryType = ApiFactory<
  CustomAuthApiRefType,
  OAuth2,
  {
    discoveryApi: DiscoveryApi;
    oauthRequestApi: OAuthRequestApi;
    configApi: Config;
  }
>;

export class AnsibleApiClient implements AnsibleApi {
  private readonly discoveryApi: DiscoveryApi;
  private readonly fetchApi: FetchApi;
  private readonly rhaapAuthApi: CustomAuthApiRefType;

  constructor(options: {
    discoveryApi: DiscoveryApi;
    fetchApi: FetchApi;
    rhaapAuthApi: CustomAuthApiRefType;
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
      const response = await this.fetchApi.fetch(
        `${baseUrl}/ansible/sync/status?aap_entities=true`,
      );
      const data = await response.json();
      return data;
    } catch {
      return {
        aap: {
          orgsUsersTeams: { lastSync: null, syncInProgress: false },
          jobTemplates: { lastSync: null, syncInProgress: false },
        },
      };
    }
  }
}

export const AAPApis: ApiFactory<
  AnsibleApi,
  AnsibleApiClient,
  {
    discoveryApi: DiscoveryApi;
    fetchApi: FetchApi;
    rhaapAuthApi: CustomAuthApiRefType;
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

export class EEBuildApiClient implements EEBuildApi {
  private readonly discoveryApi: DiscoveryApi;
  private readonly fetchApi: FetchApi;

  constructor(options: { discoveryApi: DiscoveryApi; fetchApi: FetchApi }) {
    this.discoveryApi = options.discoveryApi;
    this.fetchApi = options.fetchApi;
  }

  async triggerBuild(
    request: EEBuildRequest,
    options: EEBuildTriggerOptions,
  ): Promise<EEBuildResult> {
    const baseUrl = await this.discoveryApi.getBaseUrl('catalog');
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (options.scmProvider === 'gitlab') {
      headers['X-Gitlab-Token'] = options.scmToken;
    } else {
      headers['X-Github-Token'] = options.scmToken;
    }
    try {
      const response = await this.fetchApi.fetch(
        `${baseUrl}/ansible/ee/build`,
        {
          method: 'POST',
          headers,
          body: JSON.stringify(request),
        },
      );
      const text = await response.text();
      if (response.ok) {
        const parsed = parseExecutionEnvironmentBuildResponse(text);
        return {
          accepted: true,
          workflowId: parsed.workflowId,
          workflowUrl: parsed.workflowUrl,
          pipelineId: parsed.pipelineId,
          pipelineUrl: parsed.pipelineUrl,
          message: parsed.message,
        };
      }
      const parsed = parseExecutionEnvironmentBuildResponse(text);
      return {
        accepted: false,
        message:
          parsed.message || text || `Request failed (${response.status})`,
      };
    } catch (e) {
      return { accepted: false, message: String(e) };
    }
  }
}

export const EEBuildApis: ApiFactory<
  EEBuildApi,
  EEBuildApiClient,
  { discoveryApi: DiscoveryApi; fetchApi: FetchApi }
> = createApiFactory({
  api: eeBuildApiRef,
  deps: { discoveryApi: discoveryApiRef, fetchApi: fetchApiRef },
  factory: ({ discoveryApi, fetchApi }) =>
    new EEBuildApiClient({ discoveryApi, fetchApi }),
});

export const AapAuthApi: AAPAuthApiFactoryType = createApiFactory({
  api: rhAapAuthApiRef,
  deps: {
    discoveryApi: discoveryApiRef,
    oauthRequestApi: oauthRequestApiRef,
    configApi: configApiRef,
  },
  factory: ({ discoveryApi, oauthRequestApi, configApi }) =>
    OAuth2.create({
      configApi,
      discoveryApi,
      oauthRequestApi,
      provider: {
        id: 'rhaap',
        title: 'RH AAP',
        icon: () => null,
      },
      environment: configApi.getOptionalString('auth.environment'),
      defaultScopes: ['read', 'write'],
    }),
});
