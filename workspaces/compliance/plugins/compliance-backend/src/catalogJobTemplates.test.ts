import { jobTemplatesFromCatalogEntities } from './catalogJobTemplates';

describe('jobTemplatesFromCatalogEntities', () => {
  it('keeps AAP job template entities and ignores other catalog templates', () => {
    const templates = jobTemplatesFromCatalogEntities([
      {
        kind: 'Template',
        metadata: {
          name: 'scan-rhel',
          title: 'Scan RHEL',
          description: 'STIG scan',
          aapJobTemplateId: 10,
          tags: ['Compliance'],
          annotations: { 'ansible.com/template-source': 'aap-template' },
        },
      },
      {
        kind: 'Template',
        metadata: {
          name: 'unrelated-aap-job',
          title: 'Unrelated AAP job',
          aapJobTemplateId: 11,
          tags: ['production'],
          annotations: { 'ansible.com/template-source': 'aap-template' },
        },
      },
      {
        kind: 'Template',
        metadata: {
          name: 'local-scaffold',
          title: 'Local scaffold',
          aapJobTemplateId: 99,
        },
      },
      {
        kind: 'Component',
        metadata: {
          name: 'not-a-template',
          aapJobTemplateId: 3,
          annotations: { 'ansible.com/template-source': 'aap-template' },
        },
      },
      {
        kind: 'template',
        metadata: {
          name: 'remediate',
          aapJobTemplateId: '4',
          tags: ['compliance'],
          annotations: { 'ansible.com/template-source': 'aap-template' },
        },
      },
    ]);

    expect(templates).toEqual([
      { id: 4, name: 'remediate', description: '' },
      { id: 10, name: 'Scan RHEL', description: 'STIG scan' },
    ]);
  });

  it('drops duplicate, missing, and non-positive job template ids', () => {
    const templates = jobTemplatesFromCatalogEntities([
      entity('zeta', 2),
      entity('alpha', '2'),
      entity('alpha-again', 8),
      entity('zero', 0),
      entity('negative', -3),
      entity('fraction', 1.5),
      entity('blank', ''),
      entity('missing', undefined),
    ]);

    expect(templates).toEqual([
      { id: 8, name: 'alpha-again', description: '' },
      { id: 2, name: 'zeta', description: '' },
    ]);
  });
});

function entity(
  name: string,
  aapJobTemplateId: unknown,
): {
  kind: string;
  metadata: {
    name: string;
    aapJobTemplateId?: unknown;
    tags: string[];
    annotations: Record<string, string>;
  };
} {
  return {
    kind: 'Template',
    metadata: {
      name,
      aapJobTemplateId,
      tags: ['compliance'],
      annotations: { 'ansible.com/template-source': 'aap-template' },
    },
  };
}
