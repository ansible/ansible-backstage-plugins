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
});
