/**
 * Job templates synced from Controller land in the catalog as Template
 * entities. Compliance reads that copy instead of calling the Controller
 * job-template list API.
 */
const AAP_TEMPLATE_SOURCE = 'aap-template';

/** Catalog tag copied from the Controller label of the same name. */
export const COMPLIANCE_JOB_TEMPLATE_TAG = 'compliance';

export interface CatalogJobTemplateEntity {
  kind: string;
  metadata: {
    name: string;
    title?: string;
    description?: string;
    aapJobTemplateId?: unknown;
    annotations?: Record<string, string>;
    tags?: string[];
  };
}

export interface CatalogJobTemplate {
  id: number;
  name: string;
  description: string;
}

export function jobTemplatesFromCatalogEntities(
  entities: CatalogJobTemplateEntity[],
): CatalogJobTemplate[] {
  const templates: CatalogJobTemplate[] = [];
  const seen = new Set<number>();

  for (const entity of entities) {
    if (entity.kind.toLowerCase() !== 'template') {
      continue;
    }
    if (
      entity.metadata.annotations?.['ansible.com/template-source'] !==
      AAP_TEMPLATE_SOURCE
    ) {
      continue;
    }
    if (!hasComplianceTag(entity.metadata.tags)) {
      continue;
    }

    const id = parseJobTemplateId(entity.metadata.aapJobTemplateId);
    if (id === undefined || seen.has(id)) {
      continue;
    }
    seen.add(id);

    templates.push({
      id,
      name: entity.metadata.title || entity.metadata.name,
      description: entity.metadata.description ?? '',
    });
  }

  templates.sort(
    (left, right) =>
      left.name.localeCompare(right.name) || left.id - right.id,
  );
  return templates;
}

function hasComplianceTag(tags: string[] | undefined): boolean {
  return (tags ?? []).some(
    tag => tag.toLowerCase() === COMPLIANCE_JOB_TEMPLATE_TAG,
  );
}

function parseJobTemplateId(value: unknown): number | undefined {
  const id = typeof value === 'number' ? value : Number(value);
  if (!Number.isInteger(id) || id <= 0) {
    return undefined;
  }
  return id;
}
