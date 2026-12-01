import type { Request, Response, RequestHandler } from 'express';
import type {
  BackstageCredentials,
  LoggerService,
  HttpAuthService,
  AuthService,
} from '@backstage/backend-plugin-api';
import type { CatalogClient } from '@backstage/catalog-client';
import type { Entity } from '@backstage/catalog-model';
import { ANNOTATION_EDIT_URL } from '@backstage/catalog-model';
import type { Config } from '@backstage/config';
import { ResponseError } from '@backstage/errors';
import {
  GitlabClient,
  createGithubClientForWorkflowDispatch,
} from '@ansible/portal-plugin-node';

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

export function getGitHubIntegrationForHost(
  config: Config,
  host: string,
): { token?: string; apiBaseUrl?: string } {
  return getIntegrationForHost(config, 'github', host);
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

/** Parsed GitHub repository from a source/edit URL pointing at a blob or tree. */
export interface ParsedGitHubRepoFromSource {
  host: string;
  owner: string;
  repo: string;
  /** Branch or tag from the URL path (used as default workflow_dispatch ref). */
  defaultRef: string;
  /** Remaining path segments after ref (e.g. "ee1/execution-environment.yml"). */
  filePath?: string;
}

const KNOWN_FILE_EXT_RE = /\.(ya?ml|json|md|txt|cfg|ini|toml)$/i;

/**
 * Parses `https://{host}/{owner}/{repo}/blob/{ref}/...` or `/tree/{ref}/...`.
 * Also accepts `https://{host}/{owner}/{repo}` with default ref `main`.
 */
export function parseGitHubRepoFromSourceUrl(
  raw: string | undefined,
): ParsedGitHubRepoFromSource | null {
  if (!raw?.trim()) {
    return null;
  }
  try {
    const url = raw.replace(/^url:/i, '').trim();
    const u = new URL(url);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') {
      return null;
    }
    const host = u.hostname;
    const parts = u.pathname.split('/').filter(Boolean);
    if (
      parts.length >= 4 &&
      (parts[2] === 'blob' || parts[2] === 'tree' || parts[2] === 'edit')
    ) {
      const afterAction = parts.slice(3);
      const { ref, filePath } = splitRefAndPath(afterAction);
      return {
        host,
        owner: parts[0],
        repo: parts[1],
        defaultRef: ref,
        ...(filePath ? { filePath } : {}),
      };
    }
    if (parts.length === 2) {
      return {
        host,
        owner: parts[0],
        repo: parts[1],
        defaultRef: 'main',
      };
    }
    return null;
  } catch {
    return null;
  }
}

function looksLikeRefSegment(seg: string): boolean {
  if (seg.includes('.')) return true;
  if (/^v\d/i.test(seg)) return true;
  if (/^\d+$/.test(seg)) return true;
  return false;
}

/**
 * Splits URL segments after the action keyword into ref and file path.
 * Uses a file-extension heuristic to handle multi-segment refs.
 */
function splitRefAndPath(segments: string[]): {
  ref: string;
  filePath: string | undefined;
} {
  if (segments.length === 0) {
    return { ref: 'main', filePath: undefined };
  }
  if (segments.length === 1) {
    return { ref: segments[0], filePath: undefined };
  }

  let fileIdx = -1;
  for (let i = segments.length - 1; i >= 0; i--) {
    if (KNOWN_FILE_EXT_RE.test(segments[i])) {
      fileIdx = i;
      break;
    }
  }

  if (fileIdx < 0) {
    return { ref: segments.join('/'), filePath: undefined };
  }

  let pathStart = fileIdx;
  while (pathStart > 1 && !looksLikeRefSegment(segments[pathStart - 1])) {
    pathStart--;
  }
  pathStart = Math.max(pathStart, 1);

  const ref = segments.slice(0, pathStart).join('/');
  const filePath = segments.slice(pathStart).join('/');
  return { ref, filePath: filePath || undefined };
}

export interface ParsedGitLabRepoFromSource {
  host: string;
  projectPath: string;
  defaultRef: string;
  filePath?: string;
}

export function parseGitLabRepoFromSourceUrl(
  raw: string | undefined,
): ParsedGitLabRepoFromSource | null {
  if (!raw?.trim()) {
    return null;
  }
  try {
    const url = raw.replace(/^url:/i, '').trim();
    const u = new URL(url);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') {
      return null;
    }
    const host = u.hostname;
    const parts = u.pathname.split('/').filter(Boolean);
    if (parts.length < 2) {
      return null;
    }

    const dashIdx = parts.indexOf('-');
    if (
      dashIdx >= 2 &&
      dashIdx < parts.length - 1 &&
      (parts[dashIdx + 1] === 'blob' ||
        parts[dashIdx + 1] === 'tree' ||
        parts[dashIdx + 1] === 'edit')
    ) {
      const projectPath = parts.slice(0, dashIdx).join('/');
      const afterAction = parts.slice(dashIdx + 2);
      const { ref, filePath } = splitRefAndPath(afterAction);
      return {
        host,
        projectPath,
        defaultRef: ref,
        ...(filePath ? { filePath } : {}),
      };
    }

    return {
      host,
      projectPath: parts.join('/'),
      defaultRef: 'main',
    };
  } catch {
    return null;
  }
}

export interface EeBuildRequestValidated {
  entityRef: string;
  /** Optional override; when omitted, owner is derived from entity annotations. */
  owner?: string;
  /** Optional override; when omitted, repo is derived from entity annotations. */
  repo?: string;
  /** Optional override; when omitted, host is derived from entity annotations. */
  host?: string;
  customRegistryUrl: string;
  imageName: string;
  imageTag: string;
  verifyTls: boolean;
  registryType?: string;
}

function assertNoControlChars(value: string, field: string): void {
  // eslint-disable-next-line no-control-regex
  if (/[\x00-\x1f\x7f]/.test(value)) {
    throw new Error(`${field} contains invalid characters`);
  }
}

/** Rejects path traversal and absolute paths for a repo-relative directory. */
export function assertSafeRepoRelativeEeDir(eeDir: string): void {
  const normalized = eeDir.trim().replaceAll('\\', '/');
  if (normalized.startsWith('/')) {
    throw new Error('ee_dir must be relative to the repository root');
  }
  for (const segment of normalized.split('/')) {
    if (segment === '..') {
      throw new Error('ee_dir must not contain path traversal (..)');
    }
  }
}

/** File name only for EE definition (no directory components). */
export function assertSafeEeFileName(fileName: string): void {
  const t = fileName.trim();
  if (t.includes('/') || t.includes('\\')) {
    throw new Error('ee_file_name must be a file name without path separators');
  }
  if (t === '.' || t === '..') {
    throw new Error('ee_file_name is invalid');
  }
}

function requireString(val: unknown, field: string): string {
  if (typeof val !== 'string' || !val.trim()) {
    throw new Error(`${field} is required`);
  }
  return val.trim();
}

function validateStringLength(
  val: string,
  field: string,
  maxLen: number,
): void {
  if (val.length > maxLen) {
    throw new Error(`${field} is too long`);
  }
  assertNoControlChars(val, field);
}

function parseOptionalRegistryType(val: unknown): string | undefined {
  if (val === undefined) {
    return undefined;
  }
  if (typeof val !== 'string' || !val.trim()) {
    throw new Error('registryType must be a non-empty string when provided');
  }
  const trimmed = val.trim();
  assertNoControlChars(trimmed, 'registryType');
  return trimmed;
}

function trimIfString(val: unknown): string | undefined {
  return typeof val === 'string' ? val.trim() || undefined : undefined;
}

/**
 * Validates POST /ansible/ee/build JSON body.
 * @throws Error with a message suitable for HTTP 400 responses.
 */
export function parseEeBuildRequestBody(
  body: unknown,
): EeBuildRequestValidated {
  if (!body || typeof body !== 'object') {
    throw new Error('Request body must be a JSON object');
  }
  const o = body as Record<string, unknown>;

  const entityRefStr = trimIfString(o.entityRef);
  if (!entityRefStr) {
    throw new Error(
      'entityRef is required – ee_dir and ee_file_name are derived from entity annotations',
    );
  }
  validateStringLength(entityRefStr, 'entityRef', 512);

  const ownerStr = trimIfString(o.owner);
  const repoStr = trimIfString(o.repo);
  const hostStr = trimIfString(o.host);

  for (const [val, name, max] of [
    [ownerStr, 'owner', 256],
    [repoStr, 'repo', 256],
    [hostStr, 'host', 256],
  ] as const) {
    if (val) {
      validateStringLength(val, name, max);
    }
  }

  const registryStr = requireString(o.customRegistryUrl, 'customRegistryUrl');
  const imageStr = requireString(o.imageName, 'imageName');
  const imageTagStr = requireString(o.imageTag, 'imageTag');

  if (typeof o.verifyTls !== 'boolean') {
    throw new TypeError('verifyTls is required and must be a boolean');
  }

  validateStringLength(registryStr, 'customRegistryUrl', 1024);
  validateStringLength(imageStr, 'imageName', 1024);
  validateStringLength(imageTagStr, 'imageTag', 256);

  const registryTypeStr = parseOptionalRegistryType(o.registryType);

  return {
    entityRef: entityRefStr,
    ...(ownerStr ? { owner: ownerStr } : {}),
    ...(repoStr ? { repo: repoStr } : {}),
    ...(hostStr ? { host: hostStr } : {}),
    customRegistryUrl: registryStr,
    imageName: imageStr,
    imageTag: imageTagStr,
    verifyTls: o.verifyTls,
    ...(registryTypeStr ? { registryType: registryTypeStr } : {}),
  };
}

/** Resolved GitHub repository + ref for dispatching `ee-build.yml` via workflow_dispatch. */
export interface EeGithubDispatchContext {
  host: string;
  owner: string;
  repo: string;
  ref: string;
  /** Directory containing the EE definition, derived from the annotation file path. */
  eeDir?: string;
  /** EE definition file name, derived from the annotation file path. */
  eeFileName?: string;
}

function getAnnotationString(ann: Record<string, string>, key: string): string {
  const val = ann[key];
  return typeof val === 'string' ? val : '';
}

function deriveEeDirAndFile(
  filePath: string,
  entityName: string,
): { eeDir: string; eeFileName: string | undefined } {
  const lastSlash = filePath.lastIndexOf('/');
  let eeDir: string;
  let eeFileName: string | undefined;
  if (lastSlash >= 0) {
    eeDir = filePath.substring(0, lastSlash);
    eeFileName = filePath.substring(lastSlash + 1);
  } else {
    eeDir = '.';
    eeFileName = filePath;
  }
  if (eeFileName === 'catalog-info.yaml') {
    eeFileName = entityName ? `${entityName}.yml` : undefined;
  }
  assertSafeRepoRelativeEeDir(eeDir);
  if (eeFileName) {
    assertSafeEeFileName(eeFileName);
  }
  return { eeDir, eeFileName };
}

/**
 * Derives owner/repo/ref from a catalog EE Component's GitHub source or edit URL.
 * @throws Error with a message suitable for HTTP 400 when the entity cannot be used for a GitHub EE build.
 */
export function resolveGithubRepoForEeBuild(
  entity: Entity,
  gitRefOverride?: string,
): EeGithubDispatchContext {
  if (entity.kind !== 'Component') {
    throw new Error('Execution Environment build requires a Component entity');
  }
  if (entity.spec?.type !== 'execution-environment') {
    throw new Error('Entity spec.type must be execution-environment');
  }
  const ann = entity.metadata?.annotations ?? {};
  const candidates = [
    getAnnotationString(ann, ANNOTATION_EDIT_URL),
    getAnnotationString(ann, 'backstage.io/source-location'),
  ].filter(Boolean);

  if (candidates.length === 0) {
    throw new Error(
      'Execution Environment is missing a Git source annotation (backstage.io/source-location or edit URL)',
    );
  }

  const parsed = candidates
    .map(c => parseGitHubRepoFromSourceUrl(c.replace(/^url:/i, '').trim()))
    .find(Boolean);

  if (!parsed) {
    throw new Error(
      'Execution Environment source URL is not a GitHub repository URL; EE build workflow is GitHub-only',
    );
  }

  const ee = parsed.filePath
    ? deriveEeDirAndFile(parsed.filePath, entity.metadata?.name ?? '')
    : undefined;

  return {
    host: parsed.host,
    owner: parsed.owner,
    repo: parsed.repo,
    ref: (gitRefOverride ?? parsed.defaultRef).trim(),
    ...(ee?.eeDir ? { eeDir: ee.eeDir } : {}),
    ...(ee?.eeFileName ? { eeFileName: ee.eeFileName } : {}),
  };
}

/**
 * Validates a GitHub host is safe and allowed by the integrations config.
 * Returns an error message string if invalid, or `undefined` if the host is OK.
 */
export function validateGitHubHost(
  config: Config,
  host: string,
): string | undefined {
  if (!isSafeHostname(host)) {
    return 'Invalid GitHub host in entity URL';
  }
  if (!isGitHubHostAllowedForProxy(config, host)) {
    return `Host '${host}' is not allowed. Configure it under integrations.github.`;
  }
  return undefined;
}

export interface EeGitlabDispatchContext {
  host: string;
  projectPath: string;
  ref: string;
  eeDir?: string;
  eeFileName?: string;
}

function deriveEeFromParsedGitLabUrl(
  parsed: ParsedGitLabRepoFromSource,
  entityName: string,
  gitRefOverride?: string,
): { ref: string; eeDir?: string; eeFileName?: string } {
  if (parsed.filePath) {
    const ee = deriveEeDirAndFile(parsed.filePath, entityName);
    return {
      ref: (gitRefOverride ?? parsed.defaultRef).trim(),
      ...(ee.eeDir ? { eeDir: ee.eeDir } : {}),
      ...(ee.eeFileName ? { eeFileName: ee.eeFileName } : {}),
    };
  }

  // Without a filePath we cannot distinguish a slashed branch name
  // (e.g. "release/2.5") from "ref + eeDir". Treat the entire
  // defaultRef as the ref to avoid mis-parsing.
  return { ref: (gitRefOverride ?? parsed.defaultRef).trim() };
}

export function resolveGitlabRepoForEeBuild(
  entity: Entity,
  gitRefOverride?: string,
): EeGitlabDispatchContext {
  if (entity.kind !== 'Component') {
    throw new Error('Execution Environment build requires a Component entity');
  }
  if (entity.spec?.type !== 'execution-environment') {
    throw new Error('Entity spec.type must be execution-environment');
  }
  const ann = entity.metadata?.annotations ?? {};
  const candidates = [
    getAnnotationString(ann, ANNOTATION_EDIT_URL),
    getAnnotationString(ann, 'backstage.io/source-location'),
  ].filter(Boolean);

  if (candidates.length === 0) {
    throw new Error(
      'Execution Environment is missing a Git source annotation (backstage.io/source-location or edit URL)',
    );
  }

  const parsed = candidates
    .map(c => parseGitLabRepoFromSourceUrl(c.replace(/^url:/i, '').trim()))
    .find(Boolean);

  if (!parsed) {
    throw new Error(
      'Execution Environment source URL is not a GitLab repository URL',
    );
  }

  const derived = deriveEeFromParsedGitLabUrl(
    parsed,
    entity.metadata?.name ?? '',
    gitRefOverride,
  );

  return {
    host: parsed.host,
    projectPath: parsed.projectPath,
    ...derived,
  };
}

export function validateGitLabHost(
  config: Config,
  host: string,
): string | undefined {
  if (!isSafeHostname(host)) {
    return 'Invalid GitLab host in entity URL';
  }
  if (!isGitLabHostAllowedForProxy(config, host)) {
    return `Host '${host}' is not allowed. Configure it under integrations.gitlab.`;
  }
  return undefined;
}

/** Returns `true` when the error message looks like a client/validation issue from EE build. */
export function isKnownEeBuildError(msg: string): boolean {
  return (
    msg.includes('execution-environment') ||
    msg.includes('GitHub') ||
    msg.includes('GitLab') ||
    msg.includes('source') ||
    msg.includes('Component')
  );
}

/** `res.locals` key where EE build middleware stores credentials for the route handler. */
export const EE_BUILD_CATALOG_CREDENTIALS_LOCALS_KEY =
  'rhaapEeBuildCatalogCredentials' as const;

export type ResolvedEeEntity =
  | {
      provider: 'github';
      gh: { host: string; owner: string; repo: string; ref: string };
      eeDir: string | undefined;
      eeFileName: string | undefined;
    }
  | {
      provider: 'gitlab';
      gl: EeGitlabDispatchContext;
      eeDir: string | undefined;
      eeFileName: string | undefined;
    };

export async function resolveEntityAndRepo(
  response: Response,
  auth: AuthService,
  catalogClient: CatalogClient,
  entityRef: string,
): Promise<ResolvedEeEntity | undefined> {
  const credentials = (
    response.locals as Record<string, BackstageCredentials | undefined>
  )[EE_BUILD_CATALOG_CREDENTIALS_LOCALS_KEY];
  if (!credentials) {
    response.status(500).json({
      error: 'Internal error: missing auth context for EE build',
    });
    return undefined;
  }

  try {
    const { token: catalogToken } = await auth.getPluginRequestToken({
      onBehalfOf: credentials,
      targetPluginId: 'catalog',
    });

    const entity = await catalogClient.getEntityByRef(entityRef, {
      token: catalogToken,
    });
    if (!entity) {
      response.status(404).json({
        error: 'Entity not found or not visible with your credentials',
      });
      return undefined;
    }

    const scmProvider =
      entity.metadata?.annotations?.['ansible.io/scm-provider'] ?? '';

    if (scmProvider.toLowerCase() === 'gitlab') {
      const resolved = resolveGitlabRepoForEeBuild(entity);
      return {
        provider: 'gitlab',
        gl: resolved,
        eeDir: resolved.eeDir,
        eeFileName: resolved.eeFileName,
      };
    }

    const resolved = resolveGithubRepoForEeBuild(entity);
    return {
      provider: 'github',
      gh: resolved,
      eeDir: resolved.eeDir,
      eeFileName: resolved.eeFileName,
    };
  } catch (error) {
    if (error instanceof ResponseError && error.response.status === 403) {
      response.status(403).json({
        error: 'Not allowed to read this entity with your credentials',
      });
      return undefined;
    }
    const msg = error instanceof Error ? error.message : String(error);
    response.status(400).json({ error: msg });
    return undefined;
  }
}

export interface DispatchEeBuildOptions {
  response: Response;
  logger: LoggerService;
  config: Config;
  gh: { host: string; owner: string; repo: string; ref: string };
  eeDir: string;
  eeFileName: string;
  githubToken: string;
  parsedBody: {
    customRegistryUrl: string;
    imageName: string;
    imageTag: string;
    verifyTls: boolean;
  };
}

export async function dispatchEeBuild(
  opts: DispatchEeBuildOptions,
): Promise<void> {
  const {
    response,
    logger,
    config,
    gh,
    eeDir,
    eeFileName,
    githubToken,
    parsedBody,
  } = opts;
  const { apiBaseUrl } = getGitHubIntegrationForHost(config, gh.host);
  const githubClient = createGithubClientForWorkflowDispatch({
    logger,
    host: gh.host,
    token: githubToken,
    apiBaseUrl,
  });

  const ghResp = await githubClient.dispatchActionsWorkflow(
    gh.owner,
    gh.repo,
    'ee-build.yml',
    gh.ref,
    {
      ee_dir: eeDir,
      ee_file_name: eeFileName,
      ee_registry: parsedBody.customRegistryUrl,
      ee_image_name: parsedBody.imageName,
      ee_image_build_tag: parsedBody.imageTag,
      ee_registry_tls_verify: String(parsedBody.verifyTls),
    },
  );

  if (!ghResp.ok) {
    logger.warn('[ansible/ee/build] GitHub workflow_dispatch failed', {
      status: ghResp.status,
      owner: gh.owner,
      repo: gh.repo,
      body: ghResp.bodyText,
    });
    const clientErr = ghResp.status >= 400 && ghResp.status < 500;
    response.status(clientErr ? ghResp.status : 502).json({
      error: `GitHub workflow_dispatch failed: ${
        ghResp.bodyText || ghResp.statusText
      }`,
    });
    return;
  }

  logger.info(
    `[ansible/ee/build] Dispatched ee-build.yml for ${gh.owner}/${gh.repo}@${gh.ref}`,
  );

  response.status(202).json({
    message: 'Build started',
    ...(ghResp.workflowRunId && {
      workflow_id: ghResp.workflowRunId,
    }),
    ...(ghResp.workflowRunUrl && {
      workflow_url: ghResp.workflowRunUrl,
    }),
  });
}

export interface DispatchEeBuildGitlabOptions {
  response: Response;
  logger: LoggerService;
  config: Config;
  gl: EeGitlabDispatchContext;
  eeDir: string;
  eeFileName: string;
  gitlabToken: string;
  parsedBody: {
    customRegistryUrl: string;
    imageName: string;
    imageTag: string;
    verifyTls: boolean;
  };
}

export async function dispatchEeBuildGitlab(
  opts: DispatchEeBuildGitlabOptions,
): Promise<void> {
  const {
    response,
    logger,
    config,
    gl,
    eeDir,
    eeFileName,
    gitlabToken,
    parsedBody,
  } = opts;
  const { apiBaseUrl } = getGitLabIntegrationForHost(config, gl.host);
  const gitlabClient = createGitLabPipelineClient({
    config,
    logger,
    host: gl.host,
    token: gitlabToken,
    apiBaseUrl,
    gitlabUseBearerAuth: true, // OAuth user tokens require Bearer auth, unlike server PATs
  });

  const glResp = await gitlabClient.triggerPipeline(gl.projectPath, gl.ref, [
    { key: 'EE_DIR', value: eeDir },
    { key: 'EE_FILE_NAME', value: eeFileName },
    { key: 'EE_REGISTRY', value: parsedBody.customRegistryUrl },
    { key: 'EE_IMAGE_NAME', value: parsedBody.imageName },
    { key: 'EE_IMAGE_BUILD_TAG', value: parsedBody.imageTag },
    { key: 'EE_REGISTRY_TLS_VERIFY', value: String(parsedBody.verifyTls) },
  ]);

  if (!glResp.ok) {
    logger.warn('[ansible/ee/build] GitLab pipeline trigger failed', {
      status: glResp.status,
      projectPath: gl.projectPath,
      body: glResp.bodyText,
    });
    const clientErr = glResp.status >= 400 && glResp.status < 500;
    response.status(clientErr ? glResp.status : 502).json({
      error: `GitLab pipeline trigger failed: ${
        glResp.bodyText || glResp.statusText
      }`,
    });
    return;
  }

  logger.info(
    `[ansible/ee/build] Triggered pipeline for ${gl.projectPath}@${gl.ref}`,
  );

  response.status(202).json({
    message: 'Build started',
    ...(glResp.pipelineId && { pipeline_id: glResp.pipelineId }),
    ...(glResp.pipelineUrl && { pipeline_url: glResp.pipelineUrl }),
  });
}

export interface HandleEeBuildDispatchOptions {
  request: { headers: Record<string, string | string[] | undefined> };
  response: Response;
  logger: LoggerService;
  config: Config;
  resolved: ResolvedEeEntity;
  parsedBody: EeBuildRequestValidated;
}

export async function handleEeBuildDispatch(
  opts: HandleEeBuildDispatchOptions,
): Promise<void> {
  const { request, response, logger, config, resolved, parsedBody } = opts;
  const { eeDir, eeFileName } = resolved;

  if (!eeDir || !eeFileName) {
    response.status(400).json({
      error: 'Could not determine ee_dir/ee_file_name from entity annotations.',
    });
    return;
  }

  if (resolved.provider === 'gitlab') {
    const hostErr = validateGitLabHost(config, resolved.gl.host);
    if (hostErr) {
      response.status(400).json({ error: hostErr });
      return;
    }
    const gitlabToken = request.headers['x-gitlab-token'] as string;
    if (!gitlabToken) {
      response.status(400).json({
        error:
          'No GitLab token available to trigger the pipeline. Send X-Gitlab-Token header.',
      });
      return;
    }
    await dispatchEeBuildGitlab({
      response,
      logger,
      config,
      gl: resolved.gl,
      eeDir,
      eeFileName,
      gitlabToken,
      parsedBody,
    });
    return;
  }

  const hostErr = validateGitHubHost(config, resolved.gh.host);
  if (hostErr) {
    response.status(400).json({ error: hostErr });
    return;
  }
  const githubToken = request.headers['x-github-token'] as string;
  if (!githubToken) {
    response.status(400).json({
      error:
        'No GitHub token available to dispatch the workflow. Send X-Github-Token header.',
    });
    return;
  }
  await dispatchEeBuild({
    response,
    logger,
    config,
    gh: resolved.gh,
    eeDir,
    eeFileName,
    githubToken,
    parsedBody,
  });
}

export function getSkipTlsVerifyHosts(config: Config): string[] {
  return (
    config.getOptionalStringArray('catalog.ansible.skipTlsVerifyForHosts') ?? []
  );
}

/** EE build service subjects must be explicitly allowed; missing or empty lists deny services. */
export interface RequireUserOrExternalAccessDeps {
  httpAuth: HttpAuthService;
  auth: AuthService;
  logger: LoggerService;
  allowedExternalAccessSubjects?: string[];
}

/**
 * Authenticates the request as a Backstage user or an allowed external-access (service) principal.
 * @returns Credentials when the caller may proceed; otherwise sends 401/403 and returns null.
 */
export function checkRequireUserOrExternalAccess(
  deps: RequireUserOrExternalAccessDeps,
): (req: Request, res: Response) => Promise<BackstageCredentials | null> {
  const { httpAuth, auth, logger, allowedExternalAccessSubjects } = deps;
  return async (
    req: Request,
    res: Response,
  ): Promise<BackstageCredentials | null> => {
    try {
      const credentials = await httpAuth.credentials(req as any, {
        allow: ['user', 'service'],
      });
      if (auth.isPrincipal(credentials, 'service')) {
        const subject = credentials.principal.subject;
        const allowed =
          allowedExternalAccessSubjects?.includes(subject) === true;
        if (allowed) {
          logger.info(
            `[EE build] Allowing request: external access (service principal, subject=${subject})`,
          );
          return credentials;
        }
        logger.warn(
          `[EE build] Rejecting request: service principal subject '${subject}' not in allowedExternalAccessSubjects`,
        );
        res.status(403).json({
          error:
            'Forbidden: external access subject not allowed for this endpoint',
        });
        return null;
      }
      return credentials;
    } catch (error) {
      const errorMessage =
        error instanceof Error ? error.message : String(error);
      logger.debug(`[EE build] Authentication failed: ${errorMessage}`);
      res.status(401).json({ error: 'Authentication required' });
      return null;
    }
  };
}

/**
 * Middleware for POST /ansible/ee/build: user session or allowlisted external access token.
 * Stores {@link BackstageCredentials} on `res.locals[EE_BUILD_CATALOG_CREDENTIALS_LOCALS_KEY]`.
 */
export function createRequireUserOrExternalAccessMiddleware(
  deps: RequireUserOrExternalAccessDeps,
): RequestHandler {
  const authenticate = checkRequireUserOrExternalAccess(deps);
  return async (req: Request, res: Response, next: (err?: unknown) => void) => {
    const credentials = await authenticate(req, res);
    if (credentials) {
      (res.locals as Record<string, BackstageCredentials>)[
        EE_BUILD_CATALOG_CREDENTIALS_LOCALS_KEY
      ] = credentials;
      res.locals.credentials = credentials;
      next();
    }
  };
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
