import {
  createApiFactory,
  createApiRef,
  discoveryApiRef,
  fetchApiRef,
  type DiscoveryApi,
  type FetchApi,
  type ApiFactory,
} from '@backstage/core-plugin-api';
import type {
  EEBuildRequest,
  EEBuildResult,
} from '@ansible/portal-scaffolder-common';

export type {
  EEBuildRegistryType,
  EEBuildRequest,
  EEBuildResult,
} from '@ansible/portal-scaffolder-common';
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
  id: 'plugin.content-development.ee-build',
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
