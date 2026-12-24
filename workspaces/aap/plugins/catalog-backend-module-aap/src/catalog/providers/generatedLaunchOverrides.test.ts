/** @jest-environment node */
import request from 'supertest';
import { createBackendModule } from '@backstage/backend-plugin-api';
import { mockServices, startTestBackend } from '@backstage/backend-test-utils';
import { catalogServiceMock } from '@backstage/plugin-catalog-node/testUtils';
import scaffolderBackend from '@backstage/plugin-scaffolder-backend';
import {
  createTemplateAction,
  scaffolderActionsExtensionPoint,
} from '@backstage/plugin-scaffolder-node';
import type { Entity } from '@backstage/catalog-model';
import type {
  IJobTemplate,
  ISurvey,
  InstanceGroup,
  ILabel,
} from '@ansible/aap-common';
import { mockJobTemplateResponse } from '@ansible/aap-node';
import { generateTemplate, getSurveyDetails } from './dynamicJobTemplate';

// The shared raw Controller fixture includes nullable API fields.
const baseJob = mockJobTemplateResponse[0] as unknown as IJobTemplate;
const job: IJobTemplate = {
  ...baseJob,
  webhook_url: '',
  webhook_key: '',
  summary_fields: {
    ...baseJob.summary_fields,
    labels: {
      count: 1,
      results: [{ id: 998, name: 'saved-label' }] as ILabel[],
    },
  },
  ask_labels_on_launch: true,
  ask_instance_groups_on_launch: true,
  ask_verbosity_on_launch: true,
  verbosity: 3,
};
const groups = [{ id: 999, name: 'saved-group' }] as InstanceGroup[];
function template(survey: ISurvey | null = null) {
  return generateTemplate({
    baseUrl: 'https://controller.example.test',
    nameSpace: 'default',
    job,
    survey,
    instanceGroup: groups,
  });
}
const survey = {
  name: 'Colliding survey variables',
  description: '',
  spec: ['labels', 'instance_groups', 'aap_survey_labels'].map(variable => ({
    variable,
    question_name: variable,
    question_description: '',
    type: 'text',
    required: true,
    default: '',
    min: 0,
    max: 100,
    choices: [],
    new_question: false,
  })),
} as ISurvey;

it('shows synchronized resource defaults as information without preselecting them as overrides', () => {
  const form = (template().spec!.parameters as any[])[0];
  expect(form.properties.labels).not.toHaveProperty('default');
  expect(form.properties.instance_groups).not.toHaveProperty('default');
  expect(form.properties.labels.description).toContain('saved-label');
  expect(form.properties.instance_groups.description).toContain('saved-group');
  expect(form.properties.instance_groups.description).toContain('Controller');
});

it('keeps password survey collisions in their own secret fields', () => {
  const [form, extra] = getSurveyDetails(
    {
      properties: {
        labels: { type: 'array', 'ui:field': 'AAPResourcePicker' },
      },
      required: [],
    },
    {
      ...survey,
      spec: [{ ...survey.spec[0], type: 'password' }],
    },
  );
  expect((form.properties as any).labels['ui:field']).toBe('AAPResourcePicker');
  expect((form.properties as any).aap_survey_labels['ui:field']).toBe('Secret');
  expect(form.required).toEqual(['aap_survey_labels']);
  expect(extra.labels).toBe('${{ secrets["aap_survey_labels"] }}');
});

describe('native Scaffolder rendered launch inputs', () => {
  const received: Record<string, unknown>[] = [];
  const action = createTemplateAction({
    id: 'rhaap:launch-job-template',
    supportsDryRun: true,
    schema: {
      input: {
        token: z => z.string(),
        values: z => z.record(z.string(), z.unknown()),
      },
      output: { data: z => z.record(z.string(), z.unknown()) },
    },
    async handler(ctx) {
      received.push(ctx.input.values);
      ctx.output('data', { id: 1, status: 'successful' });
    },
  });
  const actions = createBackendModule({
    pluginId: 'scaffolder',
    moduleId: 'test-generated-launch-overrides',
    register(reg) {
      reg.registerInit({
        deps: { actions: scaffolderActionsExtensionPoint },
        async init(deps) {
          deps.actions.addActions(action);
        },
      });
    },
  });
  let backend: Awaited<ReturnType<typeof startTestBackend>>;
  beforeAll(async () => {
    backend = await startTestBackend({
      features: [
        scaffolderBackend,
        actions,
        catalogServiceMock.factory(),
        mockServices.rootConfig.factory({
          data: { scaffolder: { concurrentTasksLimit: 0 } },
        }),
      ],
    });
  });
  afterAll(async () => {
    await backend?.stop();
  });
  beforeEach(() => {
    received.length = 0;
  });
  async function renderLaunch(entity: Entity, values: Record<string, unknown>) {
    const response = await request(backend.server)
      .post('/api/scaffolder/v2/dry-run')
      .send({
        template: entity,
        values,
        secrets: { aapToken: 'test-token' },
        directoryContents: [],
      });
    expect({
      status: response.status,
      body: response.status === 200 ? undefined : response.body,
    }).toEqual({ status: 200, body: undefined });
    expect(received).toHaveLength(1);
    return received[0];
  }
  it.each([{}, { labels: [], instance_groups: [] }])(
    'omits untouched or empty resource overrides: %j',
    async values => {
      const input = await renderLaunch(template(), values);
      expect(input).not.toHaveProperty('labels');
      expect(input).not.toHaveProperty('instance_groups');
    },
  );
  it.each([0, 4])('renders stock verbosity %i as a number', async verbosity => {
    const input = await renderLaunch(template(), { verbosity });
    expect(input.verbosity).toBe(verbosity);
  });
  it('renders explicit resource overrides in their chosen order', async () => {
    const values = {
      labels: [{ id: 3 }],
      instance_groups: [{ id: 7 }, { id: 2 }],
    };
    const input = await renderLaunch(template(), values);
    expect(input).toMatchObject(values);
  });
  it('keeps colliding survey names in extraVariables without overwriting launch prompts', async () => {
    const entity = template(survey);
    const form = (entity.spec!.parameters as any[])[0];
    expect(form.properties.labels).toMatchObject({
      'ui:field': 'PortalResourcePicker',
      'ui:options': { variant: 'aap-labels' },
    });
    expect(form.properties.instance_groups).toMatchObject({
      'ui:field': 'PortalResourcePicker',
      'ui:options': { variant: 'aap-instance-groups' },
    });
    expect(form.required).toEqual(
      expect.arrayContaining([
        'aap_survey_labels_2',
        'aap_survey_instance_groups',
        'aap_survey_labels',
      ]),
    );
    const input = await renderLaunch(entity, {
      labels: [{ id: 3 }],
      instance_groups: [{ id: 7 }, { id: 2 }],
      aap_survey_labels_2: 'survey label',
      aap_survey_instance_groups: 'survey group',
      aap_survey_labels: 'original prefixed variable',
    });
    expect(input).toMatchObject({
      labels: [{ id: 3 }],
      instance_groups: [{ id: 7 }, { id: 2 }],
      extraVariables: {
        labels: 'survey label',
        instance_groups: 'survey group',
        aap_survey_labels: 'original prefixed variable',
      },
    });
  });
});
