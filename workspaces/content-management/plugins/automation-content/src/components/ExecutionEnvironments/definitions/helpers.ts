import { ANNOTATION_EDIT_URL, type Entity } from '@backstage/catalog-model';
import { createTarArchive } from '../../../utils/tarArchiveUtils';

export function toEEDefinitionUrl(url: string, eeName: string): string {
  if (!url?.trim() || !eeName) return url ?? '';
  const cleanUrl = url.replace(/^url:/i, '').trim();
  return cleanUrl.includes('catalog-info.yaml')
    ? cleanUrl.replace(/catalog-info\.yaml$/, `${eeName}.yml`)
    : cleanUrl;
}

export function safeEEDefinitionUrl(
  url: string,
  eeName: string,
): string | null {
  const definitionUrl = toEEDefinitionUrl(url, eeName);
  try {
    const parsed = new URL(definitionUrl);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:'
      ? definitionUrl
      : null;
  } catch {
    return null;
  }
}

export function getEntityEEDefinitionUrl(entity: Entity): string {
  const raw =
    entity.metadata.annotations?.[ANNOTATION_EDIT_URL] ??
    entity.metadata.annotations?.['backstage.io/source-location'] ??
    '';
  return toEEDefinitionUrl(raw, entity.metadata.name);
}

export function downloadEntityAsTarArchive(entity: Entity): boolean {
  if (
    !entity.spec?.definition ||
    !entity.spec?.readme ||
    !entity.spec?.template
  ) {
    return false;
  }

  try {
    const name = entity.metadata.name;
    const entries = [
      { name: `${name}.yml`, content: String(entity.spec.definition) },
      { name: `README-${name}.md`, content: String(entity.spec.readme) },
      { name: `${name}-template.yml`, content: String(entity.spec.template) },
    ];
    if (entity.spec.ansible_cfg) {
      entries.push({
        name: 'ansible.cfg',
        content: String(entity.spec.ansible_cfg),
      });
    }
    if (entity.spec.mcp_vars) {
      entries.push({
        name: 'mcp-vars.yaml',
        content: String(entity.spec.mcp_vars),
      });
    }
    const blob = new Blob([createTarArchive(entries) as BlobPart], {
      type: 'application/x-tar',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${name}.tar`;
    link.click();
    URL.revokeObjectURL(url);
    return true;
  } catch {
    return false;
  }
}

const SCM_PROVIDER_ANNOTATION = 'ansible.io/scm-provider';
const SOURCE_LOCATION_ANNOTATION = 'backstage.io/source-location';

function entityHasScmSource(entity: Entity): boolean {
  const scm =
    entity.metadata.annotations?.[
      SCM_PROVIDER_ANNOTATION
    ]?.toLowerCase().trim();
  if (!scm?.includes('github') && !scm?.includes('gitlab')) {
    return false;
  }
  const rawLocation =
    entity.metadata.annotations?.[SOURCE_LOCATION_ANNOTATION]?.trim();
  if (!rawLocation) return false;

  let parsed: URL;
  try {
    parsed = new URL(rawLocation.replace(/^url:/i, '').replace(/\/$/, ''));
  } catch {
    return false;
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return false;
  }

  const parts = parsed.pathname.split('/').filter(Boolean);
  if (scm.includes('github')) {
    const treeIndex = parts.indexOf('tree');
    const blobIndex = parts.indexOf('blob');
    const markerIndex = treeIndex >= 0 ? treeIndex : blobIndex;
    return (markerIndex >= 0 ? markerIndex : Math.min(2, parts.length)) >= 2;
  }

  const dashIndex = parts.findIndex(
    (part, index) =>
      part === '-' &&
      (parts[index + 1] === 'tree' || parts[index + 1] === 'blob'),
  );
  if (dashIndex >= 0) return dashIndex >= 2;

  const treeIndex = parts.indexOf('tree');
  const blobIndex = parts.indexOf('blob');
  const markerIndex = treeIndex >= 0 ? treeIndex : blobIndex;
  return (markerIndex >= 0 ? markerIndex : parts.length) >= 2;
}

export function isEntityBuildable(entity: Entity): boolean {
  return entityHasScmSource(entity);
}

export function savedEeBuildPath(
  entityName: string,
  namespace = 'default',
): string {
  return `/self-service/ee/build/${encodeURIComponent(
    namespace,
  )}/${encodeURIComponent(entityName)}`;
}
