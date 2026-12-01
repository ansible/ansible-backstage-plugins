import type { Request, Response, RequestHandler } from 'express';
import type { LoggerService } from '@backstage/backend-plugin-api';
import type { Config } from '@backstage/config';
import type { JsonValue } from '@backstage/types';
import type {
  DefaultGithubCredentialsProvider,
  ScmIntegrationRegistry,
} from '@backstage/integration';
import { GitlabClient, resolveGithubToken } from '@ansible/portal-plugin-node';
import type { ContentAnsibleGitContentsProvider } from './contentProviderContracts';
import {
  type RequireSuperuserDeps as SharedSuperuserDeps,
  checkRequireSuperuser as sharedSuperuserCheck,
  createRequireSuperuserMiddleware as sharedSuperuserMiddleware,
} from '@ansible/portal-plugin-node';

export { createPermissionCheckMiddleware } from '@ansible/portal-plugin-node';

export type RequireSuperuserDeps = Omit<
  SharedSuperuserDeps,
  'superuserAnnotation'
>;

export const checkRequireSuperuser = (
  deps: RequireSuperuserDeps,
): ReturnType<typeof sharedSuperuserCheck> =>
  sharedSuperuserCheck({
    ...deps,
    superuserAnnotation: 'aap.platform/is_superuser',
  });

export const createRequireSuperuserMiddleware = (
  deps: RequireSuperuserDeps,
): RequestHandler =>
  sharedSuperuserMiddleware({
    ...deps,
    superuserAnnotation: 'aap.platform/is_superuser',
  });

function getIntegrationForHost(
  config: Config,
  provider: 'github' | 'gitlab',
  host: string,
): { token?: string; apiBaseUrl?: string } {
  const defaultHost = provider === 'github' ? 'github.com' : 'gitlab.com';
  const arr = config.getOptionalConfigArray(`integrations.${provider}`);
  if (!arr?.length) return {};
  for (const c of arr) {
    const h = c.getOptionalString('host') ?? defaultHost;
    if (h !== host) continue;
    const token = c.getOptionalString('token');
    const apiBaseUrl = c.getOptionalString('apiBaseUrl')?.replace(/\/$/, '');
    return { token, apiBaseUrl };
  }
  return {};
}

export function getGitLabIntegrationForHost(
  config: Config,
  host: string,
): { token?: string; apiBaseUrl?: string } {
  return getIntegrationForHost(config, 'gitlab', host);
}

export function isGitHubHostAllowedForProxy(
  config: Config,
  host: string,
): boolean {
  if (host === 'github.com') {
    return true;
  }
  const arr = config.getOptionalConfigArray('integrations.github');
  if (!arr?.length) {
    return false;
  }
  for (const c of arr) {
    const h = c.getOptionalString('host') ?? 'github.com';
    if (h === host) {
      return true;
    }
  }
  return false;
}

export function isGitLabHostAllowedForProxy(
  config: Config,
  host: string,
): boolean {
  if (host === 'gitlab.com') {
    return true;
  }
  const arr = config.getOptionalConfigArray('integrations.gitlab');
  if (!arr?.length) {
    return false;
  }
  for (const c of arr) {
    const h = c.getOptionalString('host') ?? 'gitlab.com';
    if (h === host) {
      return true;
    }
  }
  return false;
}

export function isSafeHostname(host: string): boolean {
  if (typeof host !== 'string' || host.length === 0 || host.length > 253) {
    return false;
  }
  return /^[a-zA-Z0-9]([a-zA-Z0-9.-]*[a-zA-Z0-9])?$/.test(host);
}

export function getSkipTlsVerifyHosts(config: Config): string[] {
  return (
    config.getOptionalStringArray('catalog.ansible.skipTlsVerifyForHosts') ?? []
  );
}

export function buildFileUrl(
  scmProvider: 'github' | 'gitlab',
  host: string,
  repoPath: string,
  ref: string,
  filePath: string,
): string {
  if (scmProvider === 'github') {
    return `https://${host}/${repoPath}/blob/${ref}/${filePath}`;
  }
  // gitlab
  return `https://${host}/${repoPath}/-/blob/${ref}/${filePath}`;
}

export function getDirectoryFromPath(filePath: string): string {
  const lastSlash = filePath.lastIndexOf('/');
  return lastSlash > 0 ? filePath.substring(0, lastSlash) : '';
}

export interface SyncFilter {
  scmProvider?: 'github' | 'gitlab';
  hostName?: string;
  organization?: string;
}

export function validateSyncFilter(filter: SyncFilter): string | null {
  if (!filter.scmProvider && !filter.hostName && !filter.organization) {
    return null;
  }

  if (filter.hostName && !filter.scmProvider) {
    return 'hostName requires scmProvider to be specified';
  }

  if (filter.organization) {
    if (!filter.scmProvider) {
      return 'organization requires scmProvider to be specified';
    }
    if (!filter.hostName) {
      return 'organization requires hostName to be specified';
    }
  }

  return null;
}

export interface ParsedSourceInfo {
  env: string;
  scmProvider: string;
  hostName: string;
  organization: string;
}

export function parseSourceId(sourceId: string): ParsedSourceInfo {
  const parts = sourceId.split(':');

  if (parts.length !== 4) {
    // eslint-disable-next-line no-console
    console.warn(
      `[parseSourceId] Invalid sourceId format: ${sourceId}, expected 4 parts separated by ':'`,
    );
    return {
      env: parts[0] || 'unknown',
      scmProvider: parts[1] || 'unknown',
      hostName: parts[2] || 'unknown',
      organization: parts.slice(3).join(':') || 'unknown',
    };
  }

  return {
    env: parts[0],
    scmProvider: parts[1],
    hostName: parts[2],
    organization: parts[3],
  };
}

export function providerMatchesFilter(
  providerInfo: ParsedSourceInfo,
  filter: SyncFilter,
): boolean {
  if (filter.scmProvider && providerInfo.scmProvider !== filter.scmProvider) {
    return false;
  }
  if (filter.hostName && providerInfo.hostName !== filter.hostName) {
    return false;
  }
  if (
    filter.organization &&
    providerInfo.organization !== filter.organization
  ) {
    return false;
  }
  return true;
}

export function findMatchingProviders(
  providers: ContentAnsibleGitContentsProvider[],
  filters: SyncFilter[],
): Set<string> {
  const matchedProviderIds = new Set<string>();

  for (const filter of filters) {
    for (const provider of providers) {
      const sourceId = provider.getSourceId();
      const providerInfo = parseSourceId(sourceId);

      if (providerMatchesFilter(providerInfo, filter)) {
        matchedProviderIds.add(sourceId);
      }
    }
  }

  return matchedProviderIds;
}

export interface SyncStatus {
  sync_started: number;
  already_syncing: number;
  failed: number;
  invalid: number;
}

export type SyncResultStatus =
  | 'sync_started'
  | 'already_syncing'
  | 'failed'
  | 'invalid';

export interface SCMSyncResult {
  scmProvider: string;
  hostName: string;
  organization: string;
  providerName?: string;
  status: SyncResultStatus;
  error?: { code: string; message: string };
}

/**
 * Resolves which providers to run from repository names.
 * If repositoryNames is empty, returns all providers; otherwise splits names
 * into valid (providers to run) and invalid (not in the map).
 */
export function resolveProvidersToRun<T>(
  repositoryNames: string[],
  providerMap: Map<string, T>,
  allProviders: T[],
): { providersToRun: T[]; invalidRepositories: string[] } {
  const invalidRepositories: string[] = [];
  if (repositoryNames.length === 0) {
    return { providersToRun: allProviders, invalidRepositories };
  }
  const providersToRun: T[] = [];
  for (const name of repositoryNames) {
    const provider = providerMap.get(name);
    if (provider === undefined) {
      invalidRepositories.push(name);
    } else {
      providersToRun.push(provider);
    }
  }
  return { providersToRun, invalidRepositories };
}

/** Result entry for a repository that was not found in configured providers */
export interface InvalidRepositoryResult {
  repositoryName: string;
  status: 'invalid';
  error: { code: string; message: string };
}

/**
 * Builds sync result entries for invalid (unknown) repository names.
 */
export function buildInvalidRepositoryResults(
  invalidRepositories: string[],
): InvalidRepositoryResult[] {
  return invalidRepositories.map(repositoryName => ({
    repositoryName,
    status: 'invalid' as const,
    error: {
      code: 'INVALID_REPOSITORY',
      message: `Repository '${repositoryName}' not found in configured providers`,
    },
  }));
}

/**
 * Computes the HTTP status code for the PAH collection sync response based on
 * result flags and whether the request was empty.
 */
export function getSyncResponseStatusCode(params: {
  results: { status: string }[];
  emptyRequest: boolean;
}): number {
  const { results, emptyRequest } = params;
  const hasFailures = results.some(r => r.status === 'failed');
  const hasStarted = results.some(r => r.status === 'sync_started');
  const hasInvalid = results.some(r => r.status === 'invalid');
  const allStarted =
    results.length > 0 && results.every(r => r.status === 'sync_started');
  const allSkipped =
    results.length > 0 && results.every(r => r.status === 'already_syncing');
  const allFailed =
    results.length > 0 && results.every(r => r.status === 'failed');
  const allInvalid =
    results.length > 0 && results.every(r => r.status === 'invalid');

  if (
    allInvalid ||
    emptyRequest ||
    (hasInvalid && hasFailures && !hasStarted)
  ) {
    return 400;
  }
  if (allFailed) return 500;
  if (allStarted) return 202;
  if (allSkipped) return 200;
  return 207; // Mixed results (e.g., some started + some skipped/failed/invalid)
}

export interface CIActivityDeps {
  config: Config;
  logger: LoggerService;
  scmIntegrations: ScmIntegrationRegistry;
  githubCredentialsProvider: DefaultGithubCredentialsProvider;
}

const CI_CACHE_TTL_MS = 60_000;

const CI_CACHE_MAX_ENTRIES = 500;

const ciActivityCache = new Map<
  string,
  { data: JsonValue; status: number; timestamp: number }
>();

function getCIActivityCacheKey(
  provider: string,
  params: Record<string, string | number>,
): string {
  return `${provider}:${JSON.stringify(params)}`;
}

function getCachedCIActivity(
  key: string,
): { data: JsonValue; status: number } | null {
  const entry = ciActivityCache.get(key);
  if (!entry) return null;
  if (Date.now() - entry.timestamp > CI_CACHE_TTL_MS) {
    ciActivityCache.delete(key);
    return null;
  }
  return { data: entry.data, status: entry.status };
}

function setCachedCIActivity(
  key: string,
  data: JsonValue,
  status: number,
): void {
  if (ciActivityCache.size >= CI_CACHE_MAX_ENTRIES) {
    const oldest = ciActivityCache.keys().next().value;
    if (oldest !== undefined) ciActivityCache.delete(oldest);
  }
  ciActivityCache.set(key, { data, status, timestamp: Date.now() });
}

export function clearCIActivityCache(): void {
  ciActivityCache.clear();
}

export interface CIActivityResult {
  status: number;
  data: JsonValue;
}

export interface CIActivityError {
  status: number;
  error: string;
}

export async function fetchGitHubCIActivityData(
  deps: CIActivityDeps,
  params: { owner: string; repo: string; host: string; perPage: number },
): Promise<CIActivityResult | CIActivityError> {
  const { config, logger, scmIntegrations, githubCredentialsProvider } = deps;
  const { owner, repo, host, perPage } = params;

  if (!owner || !repo) {
    return {
      status: 400,
      error: 'Missing required parameters for GitHub: owner, repo',
    };
  }

  if (!isSafeHostname(host)) {
    return { status: 400, error: 'Invalid host' };
  }

  if (!isGitHubHostAllowedForProxy(config, host)) {
    return { status: 400, error: `Host '${host}' is not allowed` };
  }

  const cacheKey = getCIActivityCacheKey('github', {
    owner,
    repo,
    host,
    perPage,
  });
  const cached = getCachedCIActivity(cacheKey);
  if (cached) return { status: cached.status, data: cached.data };

  let token: string | undefined;
  let apiBase: string | undefined;
  try {
    const resolved = await resolveGithubToken({
      integrations: scmIntegrations,
      credentialsProvider: githubCredentialsProvider,
      logger,
      host,
      organization: owner,
      repository: repo,
    });
    token = resolved.token;
    apiBase = resolved.apiBaseUrl;
  } catch {
    token = undefined;
  }

  if (!token) {
    return { status: 400, error: 'Missing GitHub authorization' };
  }

  if (!apiBase) {
    apiBase =
      host === 'github.com'
        ? 'https://api.github.com'
        : `https://${host}/api/v3`;
  }
  const apiUrl = `${apiBase}/repos/${encodeURIComponent(
    owner,
  )}/${encodeURIComponent(repo)}/actions/runs?per_page=${perPage}`;

  try {
    const fetchResponse = await fetch(apiUrl, {
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
      },
    });

    const data = (await fetchResponse.json()) as JsonValue;

    if (!fetchResponse.ok) {
      logger.warn('[CI Activity] GitHub API returned non-OK', {
        status: fetchResponse.status,
        owner,
        repo,
        host,
      });
    }

    setCachedCIActivity(cacheKey, data, fetchResponse.status);
    return { status: fetchResponse.status, data };
  } catch (err) {
    logger.warn(
      'CI Activity (GitHub) failed',
      err instanceof Error ? err : undefined,
    );
    return { status: 502, error: 'Failed to fetch GitHub workflow runs' };
  }
}

function createGitLabPipelineClient(opts: {
  config: Config;
  logger: LoggerService;
  host: string;
  token: string;
  apiBaseUrl?: string;
  gitlabUseBearerAuth?: boolean;
}): InstanceType<typeof GitlabClient> {
  const hostLower = opts.host.toLowerCase();
  const skipTlsVerify = getSkipTlsVerifyHosts(opts.config)
    .filter(isSafeHostname)
    .some(h => h.toLowerCase() === hostLower);

  return new GitlabClient({
    config: {
      scmProvider: 'gitlab',
      host: opts.host,
      organization: '',
      token: opts.token,
      apiBaseUrl: opts.apiBaseUrl,
      checkSSL: !skipTlsVerify,
      gitlabUseBearerAuth: opts.gitlabUseBearerAuth,
    },
    logger: opts.logger,
  });
}

export async function fetchGitLabCIActivityData(
  deps: CIActivityDeps,
  params: { projectPath: string; host: string; perPage: number },
): Promise<CIActivityResult | CIActivityError> {
  const { config, logger } = deps;
  const { projectPath, host, perPage } = params;

  if (!projectPath) {
    return { status: 400, error: 'Missing required parameter: projectPath' };
  }

  if (!isSafeHostname(host)) {
    return { status: 400, error: 'Invalid host' };
  }

  if (!isGitLabHostAllowedForProxy(config, host)) {
    return { status: 400, error: `Host '${host}' is not allowed` };
  }

  const cacheKey = getCIActivityCacheKey('gitlab', {
    projectPath,
    host,
    perPage,
  });
  const cached = getCachedCIActivity(cacheKey);
  if (cached) return { status: cached.status, data: cached.data };

  const { token: tokenFromConfig, apiBaseUrl: apiBaseFromConfig } =
    getGitLabIntegrationForHost(config, host);
  const token = tokenFromConfig;

  if (!token) {
    return { status: 400, error: 'Missing GitLab authorization' };
  }

  const client = createGitLabPipelineClient({
    config,
    logger,
    host,
    token,
    apiBaseUrl: apiBaseFromConfig,
  });

  try {
    const { ok, status, data } = await client.getPipelines(projectPath, {
      perPage,
    });

    if (!ok) {
      logger.warn('[CI Activity] GitLab API returned non-OK', {
        status,
        projectPath,
        host,
      });
    }

    setCachedCIActivity(cacheKey, data as JsonValue, status);
    return { status, data: data as JsonValue };
  } catch (err) {
    logger.warn(
      'CI Activity (GitLab) failed',
      err instanceof Error ? err : undefined,
    );
    return { status: 502, error: 'Failed to fetch GitLab pipelines' };
  }
}

export async function handleGitHubCIActivity(
  deps: CIActivityDeps,
  request: Request,
  response: Response,
  perPage: number,
): Promise<void> {
  const { config, logger, scmIntegrations, githubCredentialsProvider } = deps;
  const owner = request.query.owner as string | undefined;
  const repo = request.query.repo as string | undefined;
  const host = (request.query.host as string) || 'github.com';

  if (!owner || !repo) {
    response.status(400).json({
      error: 'Missing required query parameters for GitHub: owner, repo',
    });
    return;
  }

  if (!isSafeHostname(host)) {
    response.status(400).json({
      error: 'Invalid host: must be a valid hostname (e.g. github.com)',
    });
    return;
  }

  if (!isGitHubHostAllowedForProxy(config, host)) {
    response.status(400).json({
      error: `Host '${host}' is not allowed for GitHub CI activity. Add it under integrations.github in app-config, or use github.com.`,
    });
    return;
  }

  // Resolve token: GitHub App installation token → integration PAT → request header.
  let token: string | undefined;
  let apiBase: string | undefined;
  try {
    const resolved = await resolveGithubToken({
      integrations: scmIntegrations,
      credentialsProvider: githubCredentialsProvider,
      logger,
      host,
      organization: owner,
      repository: repo,
    });
    token = resolved.token;
    apiBase = resolved.apiBaseUrl;
  } catch {
    const tokenFromRequest = request.headers.authorization?.replace(
      /^Bearer\s+/i,
      '',
    );
    token = tokenFromRequest;
  }

  if (!token) {
    response.status(400).json({
      error:
        'Missing authorization (Authorization header or integrations.github token in config)',
    });
    return;
  }

  if (!apiBase) {
    apiBase =
      host === 'github.com'
        ? 'https://api.github.com'
        : `https://${host}/api/v3`;
  }
  const apiUrl = `${apiBase}/repos/${encodeURIComponent(
    owner,
  )}/${encodeURIComponent(repo)}/actions/runs?per_page=${perPage}`;

  try {
    const fetchResponse = await fetch(apiUrl, {
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
      },
    });

    const data = await fetchResponse.json();

    if (!fetchResponse.ok) {
      logger.warn('[CI Activity proxy] GitHub API returned non-OK', {
        status: fetchResponse.status,
        owner,
        repo,
        host,
        body: data as JsonValue,
      });
    }

    response.status(fetchResponse.status).json(data as JsonValue);
  } catch (err) {
    logger.warn(
      'CI Activity proxy (GitHub) failed',
      err instanceof Error ? err : undefined,
    );
    response
      .status(502)
      .json({ error: 'Failed to fetch GitHub workflow runs' });
  }
}

export async function handleGitLabCIActivity(
  deps: CIActivityDeps,
  request: Request,
  response: Response,
  perPage: number,
): Promise<void> {
  const { config, logger } = deps;
  const projectPath = request.query.projectPath as string | undefined;
  const host = (request.query.host as string) || 'gitlab.com';

  if (!projectPath) {
    response.status(400).json({
      error: 'Missing required query parameter: projectPath',
    });
    return;
  }

  if (!isSafeHostname(host)) {
    response.status(400).json({
      error: 'Invalid host: must be a valid hostname (e.g. gitlab.com)',
    });
    return;
  }

  if (!isGitLabHostAllowedForProxy(config, host)) {
    response.status(400).json({
      error: `Host '${host}' is not allowed for GitLab CI activity. Add it under integrations.gitlab in app-config, or use gitlab.com.`,
    });
    return;
  }

  const tokenFromRequest =
    (request.headers['private-token'] as string) ||
    request.headers.authorization?.replace(/^Bearer\s+/i, '');
  const { token: tokenFromConfig, apiBaseUrl: apiBaseFromConfig } =
    getGitLabIntegrationForHost(config, host);
  const token = tokenFromConfig || tokenFromRequest;

  if (!token) {
    response.status(400).json({
      error:
        'Missing projectPath or authorization (PRIVATE-TOKEN, Authorization header, or integrations.gitlab token in config)',
    });
    return;
  }

  const client = createGitLabPipelineClient({
    config,
    logger,
    host,
    token,
    apiBaseUrl: apiBaseFromConfig,
  });

  try {
    const { ok, status, data } = await client.getPipelines(projectPath, {
      perPage,
    });

    if (!ok) {
      logger.warn('[CI Activity proxy] GitLab API returned non-OK', {
        status,
        projectPath,
        host,
        body: data as JsonValue,
      });
    }

    response.status(status).json(data as JsonValue);
  } catch (err) {
    logger.warn(
      'CI Activity proxy (GitLab) failed',
      err instanceof Error ? err : undefined,
    );
    response.status(502).json({ error: 'Failed to fetch GitLab pipelines' });
  }
}

/**
 * Detects SCM upstream auth failures from error messages thrown by
 * Backstage integrations / Octokit / GitLab clients when the app-config token is bad.
 */
export function isScmIntegrationAuthFailure(message: string): boolean {
  const m = message.toLowerCase();

  // Upstream APIs typically surface invalid/expired integration tokens as 401.
  if (/\b401\b/.test(m)) {
    return true;
  }

  const hints = [
    'bad credentials',
    'bad token',
    'invalid token',
    'expired token',
    'token expired',
    'not authenticated',
    'could not authenticate',
    'failed to authenticate',
    'must be authenticated',
    'authentication failed',
    'incorrect authentication',
    'oauth token',
    'revoked',
    'requires authentication',
    'could not resolve github token',
    'could not resolve gitlab token',
    'unable to authenticate',
    'permission denied',
  ];

  return hints.some(h => m.includes(h));
}
