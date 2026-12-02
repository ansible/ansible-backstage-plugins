import type { Entity } from '@backstage/catalog-model';

const SCM_PROVIDER_ANNOTATION = 'ansible.io/scm-provider';
const SOURCE_LOCATION_ANNOTATION = 'backstage.io/source-location';

function parseAnnotatedSourceLocation(rawLocation: string): URL | null {
  const cleanUrl = rawLocation.replace(/^url:/i, '').replace(/\/$/, '').trim();
  try {
    return new URL(cleanUrl);
  } catch {
    return null;
  }
}

/** Index of `tree` or `blob` in path segments, or -1 if neither. */
function indexOfTreeOrBlob(parts: string[]): number {
  const treeIdx = parts.indexOf('tree');
  if (treeIdx >= 0) {
    return treeIdx;
  }
  const blobIdx = parts.indexOf('blob');
  return blobIdx >= 0 ? blobIdx : -1;
}

function githubRepoBaseUrl(origin: string, parts: string[]): string | null {
  const markerIdx = indexOfTreeOrBlob(parts);
  const cut = markerIdx >= 0 ? markerIdx : Math.min(2, parts.length);
  const segs = parts.slice(0, cut);
  if (segs.length < 2) {
    return null;
  }
  return `${origin}/${segs[0]}/${segs[1]}`;
}

function gitlabTreeOrBlobStartIndex(parts: string[]): number {
  for (let i = 0; i < parts.length - 1; i++) {
    if (
      parts[i] === '-' &&
      (parts[i + 1] === 'tree' || parts[i + 1] === 'blob')
    ) {
      return i;
    }
  }
  return -1;
}

function gitlabRepoBaseUrl(origin: string, parts: string[]): string | null {
  const dashIdx = gitlabTreeOrBlobStartIndex(parts);
  if (dashIdx >= 0) {
    const segs = parts.slice(0, dashIdx);
    if (segs.length < 2) {
      return null;
    }
    return `${origin}/${segs.join('/')}`;
  }

  const markerIdx = indexOfTreeOrBlob(parts);
  const segs = markerIdx >= 0 ? parts.slice(0, markerIdx) : parts;
  if (segs.length < 2) {
    return null;
  }
  return `${origin}/${segs.join('/')}`;
}

/**
 * Returns a repository base URL for ScmAuth (e.g. https://github.com/org/repo),
 * or null if the entity is not linked to GitHub/GitLab SCM.
 */
export function getScmRepoUrlForAuth(entity: Entity): string | null {
  const rawLocation =
    entity?.metadata?.annotations?.[SOURCE_LOCATION_ANNOTATION];
  const scmRaw = entity?.metadata?.annotations?.[SCM_PROVIDER_ANNOTATION];
  if (!rawLocation || !scmRaw) {
    return null;
  }

  const parsed = parseAnnotatedSourceLocation(rawLocation);
  if (
    !parsed ||
    !['http:', 'https:'].includes(parsed.protocol) ||
    parsed.username ||
    parsed.password
  ) {
    return null;
  }

  const parts = parsed.pathname.split('/').filter(Boolean);
  if (parts.length < 2) {
    return null;
  }

  const scm = scmRaw.toLowerCase();
  if (scm.includes('github')) {
    return githubRepoBaseUrl(parsed.origin, parts);
  }
  if (scm.includes('gitlab')) {
    return gitlabRepoBaseUrl(parsed.origin, parts);
  }
  return null;
}

export function isEntityPublishedToGithub(entity: Entity): boolean {
  const scmRaw = entity?.metadata?.annotations?.[SCM_PROVIDER_ANNOTATION];
  if (!scmRaw?.trim() || !scmRaw.toLowerCase().includes('github')) {
    return false;
  }
  return getScmRepoUrlForAuth(entity) !== null;
}

export function isEntityPublishedToGitlab(entity: Entity): boolean {
  const scmRaw = entity?.metadata?.annotations?.[SCM_PROVIDER_ANNOTATION];
  if (!scmRaw?.trim() || !scmRaw.toLowerCase().includes('gitlab')) {
    return false;
  }
  return getScmRepoUrlForAuth(entity) !== null;
}

export function isSavedEEDefinition(entity: Entity): boolean {
  return (
    entity.kind.toLowerCase() === 'component' &&
    entity.spec?.type === 'execution-environment'
  );
}
export function isEntityBuildable(entity: Entity): boolean {
  return (
    isSavedEEDefinition(entity) &&
    (isEntityPublishedToGithub(entity) || isEntityPublishedToGitlab(entity))
  );
}

export function getEntityScmProvider(
  entity: Entity,
): 'github' | 'gitlab' | null {
  const scmRaw = entity?.metadata?.annotations?.[SCM_PROVIDER_ANNOTATION];
  if (!scmRaw?.trim()) return null;
  const lower = scmRaw.toLowerCase();
  if (lower.includes('github')) return 'github';
  if (lower.includes('gitlab')) return 'gitlab';
  return null;
}

function stripTrailingSlashes(value: string): string {
  let end = value.length;
  while (end > 0 && value[end - 1] === '/') {
    end -= 1;
  }
  return end === value.length ? value : value.slice(0, end);
}

/**
 * PAH registry value for the EE build API: no http(s) scheme, no trailing slashes.
 */
export function normalizePahRegistryUrlForBuild(url: string): string {
  let s = stripTrailingSlashes(url.trim());
  const lower = s.toLowerCase();
  if (lower.startsWith('https://')) {
    s = s.slice('https://'.length);
  } else if (lower.startsWith('http://')) {
    s = s.slice('http://'.length);
  }
  return stripTrailingSlashes(s).trim();
}

export function messageFromUnknownError(err: unknown): string {
  if (err instanceof Error) {
    return err.message;
  }
  if (typeof err === 'string') {
    return err;
  }
  if (typeof err === 'object' && err !== null) {
    try {
      return JSON.stringify(err);
    } catch {
      return 'Something went wrong. Try again.';
    }
  }
  if (typeof err === 'number' || typeof err === 'boolean') {
    return String(err);
  }
  if (typeof err === 'bigint') {
    return err.toString();
  }
  if (typeof err === 'symbol') {
    return err.description ? `Symbol(${err.description})` : 'Symbol';
  }
  if (typeof err === 'function') {
    return 'Unexpected function thrown as error';
  }
  return 'Unknown error';
}
