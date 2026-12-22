/**
 * @jest-environment node
 */
import { ConfigReader } from '@backstage/config';
import {
  SchedulerServiceTaskInvocationDefinition,
  SchedulerServiceTaskRunner,
} from '@backstage/backend-plugin-api';
import { mockServices } from '@backstage/backend-test-utils';
import { EntityProviderConnection } from '@backstage/plugin-catalog-node';
import { AAPJobTemplateProvider } from './AAPJobTemplateProvider';
import { mockAnsibleService } from '../mock/mockIAAPService';
import { IJobTemplate, ISurvey, InstanceGroup } from '@ansible/aap-common';

// Mock config for job template provider
const MOCK_JOB_TEMPLATE_CONFIG = {
  catalog: {
    providers: {
      rhaap: {
        development: {
          orgs: 'Default',
          sync: {
            jobTemplates: {
              enabled: true,
              surveyEnabled: true,
              labels: ['test-label', 'production'],
              schedule: {
                frequency: { minutes: 30 },
                timeout: { minutes: 3 },
              },
            },
          },
        },
      },
    },
  },
  ansible: {
    rhaap: {
      baseUrl: 'https://rhaap.test',
      token: 'testtoken',
      checkSSL: false,
    },
  },
};

// Mock job template data
const MOCK_JOB_TEMPLATE: IJobTemplate = {
  id: 1,
  type: 'job_template',
  url: '/api/v2/job_templates/1/',
  related: {
    callback: '',
    named_url: '',
    created_by: '',
    modified_by: '',
    labels: '',
    inventory: '',
    project: '',
    organization: '',
    credentials: '',
    last_job: '',
    jobs: '',
    schedules: '',
    activity_stream: '',
    launch: '',
    webhook_key: '',
    webhook_receiver: '',
    notification_templates_started: '',
    notification_templates_success: '',
    notification_templates_error: '',
    access_list: '',
    survey_spec: '',
    object_roles: '',
    instance_groups: '',
    slice_workflow_jobs: '',
    copy: '',
  },
  summary_fields: {
    organization: {
      id: 1,
      name: 'Default',
      description: 'Default organization',
    },
    inventory: {
      id: 1,
      name: 'Demo Inventory',
      description: 'Demo inventory description',
      has_active_failures: false,
      total_hosts: 0,
      hosts_with_active_failures: 0,
      total_groups: 0,
      has_inventory_sources: false,
      total_inventory_sources: 0,
      inventory_sources_with_failures: 0,
      organization_id: 1,
      kind: 'inventory',
    },
    project: {
      id: 1,
      name: 'Demo Project',
    },
    execution_environment: {
      id: 1,
      name: 'Default EE',
    },
    credentials: [],
    labels: {
      count: 2,
      results: [
        {
          id: 1,
          name: 'test-label',
          organization: 1,
          type: 'label',
          url: '/api/v2/labels/1/',
          created: '2023-01-01T00:00:00Z',
          modified: '2023-01-01T00:00:00Z',
          summary_fields: {
            created_by: {
              username: 'admin',
              first_name: 'Admin',
              last_name: 'User',
              id: 1,
            },
            modified_by: {
              username: 'admin',
              first_name: 'Admin',
              last_name: 'User',
              id: 1,
            },
            organization: {
              id: 1,
              name: 'Default',
              description: 'Default organization',
            },
          },
        },
        {
          id: 2,
          name: 'production',
          organization: 1,
          type: 'label',
          url: '/api/v2/labels/2/',
          created: '2023-01-01T00:00:00Z',
          modified: '2023-01-01T00:00:00Z',
          summary_fields: {
            created_by: {
              username: 'admin',
              first_name: 'Admin',
              last_name: 'User',
              id: 1,
            },
            modified_by: {
              username: 'admin',
              first_name: 'Admin',
              last_name: 'User',
              id: 1,
            },
            organization: {
              id: 1,
              name: 'Default',
              description: 'Default organization',
            },
          },
        },
      ],
    },
    last_job: {
      id: 1,
      name: 'Test Job',
      description: 'Test job description',
      finished: '2023-01-01T00:00:00Z',
      status: 'successful',
      failed: false,
    },
    last_update: {
      id: 1,
      name: 'Test Update',
      description: 'Test update description',
      status: 'successful',
      failed: false,
    },
    created_by: {
      id: 1,
      username: 'admin',
      first_name: 'Admin',
      last_name: 'User',
    },
    modified_by: {
      id: 1,
      username: 'admin',
      first_name: 'Admin',
      last_name: 'User',
    },
    object_roles: {
      admin_role: {
        description: 'Admin role',
        name: 'Admin',
        id: 1,
      },
      execute_role: {
        description: 'Execute role',
        name: 'Execute',
        id: 2,
      },
      read_role: {
        description: 'Read role',
        name: 'Read',
        id: 3,
      },
    },
    user_capabilities: {
      edit: true,
      delete: true,
      start: true,
      schedule: true,
      copy: true,
    },
    resolved_environment: {
      id: 1,
      name: 'Default EE',
      description: 'Default execution environment',
      image: 'quay.io/ansible/creator-ee:latest',
    },
    recent_jobs: [],
    webhook_credential: {
      id: 1,
      name: 'Test Webhook Credential',
      description: 'Test webhook credential',
      kind: 'github_token',
      cloud: false,
      credential_type: 1,
      summary_fields: {
        credential_type: {
          id: 1,
          name: 'example',
        },
      },
      type: 'credential',
    },
  },
  created: '2023-01-01T00:00:00.000000Z',
  modified: '2023-01-01T00:00:00.000000Z',
  name: 'Test Job Template',
  description: 'A test job template for unit testing',
  job_type: 'run',
  inventory: 1,
  project: 1,
  playbook: 'hello_world.yml',
  scm_branch: '',
  forks: 0,
  limit: '',
  verbosity: 0,
  extra_vars: '{}',
  job_tags: '',
  skip_tags: '',
  timeout: 0,
  use_fact_cache: false,
  organization: 1,
  last_job_run: null,
  last_job_failed: false,
  next_job_run: '2023-01-02T00:00:00.000000Z',
  status: 'successful',
  host_config_key: '',
  ask_scm_branch_on_launch: false,
  ask_diff_mode_on_launch: false,
  ask_variables_on_launch: false,
  ask_limit_on_launch: false,
  ask_tags_on_launch: false,
  ask_skip_tags_on_launch: false,
  ask_job_type_on_launch: false,
  ask_verbosity_on_launch: false,
  ask_inventory_on_launch: false,
  ask_credential_on_launch: false,
  ask_execution_environment_on_launch: false,
  ask_labels_on_launch: false,
  ask_forks_on_launch: false,
  ask_job_slice_count_on_launch: false,
  ask_timeout_on_launch: false,
  ask_instance_groups_on_launch: false,
  allow_simultaneous: false,
  job_slice_count: 1,
  webhook_service: 'github',
  webhook_credential: 1,
  prevent_instance_group_fallback: false,
  diff_mode: false,
  execution_environment: 1,
  become_enabled: false,
  survey_enabled: false,
  webhook_url: '',
  webhook_key: '',
};

// Mock survey data
const MOCK_SURVEY: ISurvey = {
  name: 'Test Survey',
  description: 'A test survey for job template',
  spec: [
    {
      question_name: 'Environment',
      question_description: 'Select target environment',
      required: true,
      type: 'multiplechoice',
      variable: 'target_env',
      min: 0,
      max: 1,
      default: 'dev',
      choices: ['dev', 'staging', 'production'],
      new_question: true,
    },
    {
      question_name: 'Number of Instances',
      question_description: 'How many instances to deploy?',
      required: false,
      type: 'integer',
      variable: 'instance_count',
      min: 1,
      max: 10,
      default: 1,
      choices: '',
      new_question: false,
    },
  ],
};

class PersistingTaskRunner implements SchedulerServiceTaskRunner {
  private tasks: SchedulerServiceTaskInvocationDefinition[] = [];

  getTasks() {
    return this.tasks;
  }

  run(task: SchedulerServiceTaskInvocationDefinition): Promise<void> {
    this.tasks.push(task);
    return Promise.resolve(undefined);
  }
}

describe('AAPJobTemplateProvider', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('fromConfig', () => {
    it('should create provider instances from config', () => {
      const config = new ConfigReader(MOCK_JOB_TEMPLATE_CONFIG);
      const logger = mockServices.logger.mock();
      const schedule = new PersistingTaskRunner();

      const providers = AAPJobTemplateProvider.fromConfig(
        config,
        mockAnsibleService,
        {
          logger,
          schedule,
        },
      );

      expect(providers).toHaveLength(1);
      expect(providers[0].getProviderName()).toEqual(
        'AAPJobTemplateProvider:development',
      );
    });

    it('should throw error when no schedule is provided', () => {
      const configWithoutSchedule = {
        ...MOCK_JOB_TEMPLATE_CONFIG,
        catalog: {
          providers: {
            rhaap: {
              development: {
                sync: {
                  jobTemplates: {
                    surveyEnabled: true,
                    labels: ['test-label', 'production'],
                  },
                },
              },
            },
          },
        },
      };

      const config = new ConfigReader(configWithoutSchedule);
      const logger = mockServices.logger.mock();

      expect(() =>
        AAPJobTemplateProvider.fromConfig(config, mockAnsibleService, {
          logger,
        }),
      ).toThrow('No schedule provided via config');
    });

    it('uses an injected task runner when enabled job templates omit a YAML schedule', () => {
      const config = new ConfigReader({
        ...MOCK_JOB_TEMPLATE_CONFIG,
        catalog: {
          providers: {
            rhaap: {
              development: {
                orgs: 'Default',
                sync: {
                  jobTemplates: {
                    enabled: true,
                    surveyEnabled: false,
                    labels: [],
                  },
                },
              },
            },
          },
        },
      });
      const logger = mockServices.logger.mock();
      const schedule = new PersistingTaskRunner();

      const providers = AAPJobTemplateProvider.fromConfig(
        config,
        mockAnsibleService,
        { logger, schedule },
      );
      expect(providers).toHaveLength(1);
      expect(providers[0].getProviderName()).toEqual(
        'AAPJobTemplateProvider:development',
      );
    });

    it('uses an injected task runner when the job-template sync block is omitted', () => {
      const config = new ConfigReader({
        catalog: {
          providers: {
            rhaap: {
              production: { orgs: ['Default'] },
            },
          },
        },
        ansible: {
          rhaap: {
            baseUrl: 'https://rhaap.test',
            token: 'testtoken',
            checkSSL: false,
          },
        },
      });
      const logger = mockServices.logger.mock();
      const schedule = new PersistingTaskRunner();

      const providers = AAPJobTemplateProvider.fromConfig(
        config,
        mockAnsibleService,
        { logger, schedule },
      );
      expect(providers).toHaveLength(1);
      expect(providers[0].getProviderName()).toEqual(
        'AAPJobTemplateProvider:production',
      );
    });

    it('skips job templates when the sync block is omitted and no runner is supplied', () => {
      const config = new ConfigReader({
        catalog: {
          providers: {
            rhaap: {
              production: { orgs: ['Default'] },
            },
          },
        },
        ansible: {
          rhaap: {
            baseUrl: 'https://rhaap.test',
            token: 'testtoken',
            checkSSL: false,
          },
        },
      });
      const logger = mockServices.logger.mock();

      expect(
        AAPJobTemplateProvider.fromConfig(config, mockAnsibleService, {
          logger,
        }),
      ).toEqual([]);
    });
  });

  describe('getProviderName', () => {
    it('should return correct provider name', () => {
      const config = new ConfigReader(MOCK_JOB_TEMPLATE_CONFIG);
      const logger = mockServices.logger.mock();
      const schedule = new PersistingTaskRunner();

      const provider = AAPJobTemplateProvider.fromConfig(
        config,
        mockAnsibleService,
        {
          logger,
          schedule,
        },
      )[0];

      expect(provider.getProviderName()).toEqual(
        'AAPJobTemplateProvider:development',
      );
    });
  });

  describe('run', () => {
    it('should fetch and process job templates successfully', async () => {
      const config = new ConfigReader(MOCK_JOB_TEMPLATE_CONFIG);
      const logger = mockServices.logger.mock();
      const schedule = new PersistingTaskRunner();

      // Mock the service response
      mockAnsibleService.syncJobTemplates.mockResolvedValue([
        {
          job: MOCK_JOB_TEMPLATE,
          survey: MOCK_SURVEY,
          instanceGroup: [],
        },
      ]);

      const provider = AAPJobTemplateProvider.fromConfig(
        config,
        mockAnsibleService,
        {
          logger,
          schedule,
        },
      )[0];

      const entityProviderConnection: EntityProviderConnection = {
        applyMutation: jest.fn(),
        refresh: jest.fn(),
      };

      await provider.connect(entityProviderConnection);

      const taskDef = schedule.getTasks()[0];
      expect(taskDef.id).toEqual('AAPJobTemplateProvider:development:run');

      // Execute the task
      await (taskDef.fn as () => Promise<void>)();

      expect(mockAnsibleService.syncJobTemplates).toHaveBeenCalledWith(
        true, // surveyEnabled
        ['test-label', 'production'], // jobTemplateLabels
        [], // jobTemplateExcludeLabels
        ['default'],
      );

      expect(entityProviderConnection.applyMutation).toHaveBeenCalledWith({
        type: 'full',
        entities: [
          {
            entity: expect.objectContaining({
              apiVersion: 'scaffolder.backstage.io/v1beta3',
              kind: 'Template',
              metadata: expect.objectContaining({
                name: 'test-job-template',
                title: 'Test Job Template',
                aapJobTemplateId: 1,
              }),
              spec: expect.objectContaining({
                type: 'automation-template',
              }),
            }),
            locationKey: 'AAPJobTemplateProvider:development',
          },
        ],
      });

      const entity = (entityProviderConnection.applyMutation as jest.Mock).mock
        .calls[0][0].entities[0].entity;
      expect(entity.metadata.annotations['ansible.com/template-source']).toBe(
        'aap-template',
      );
    });

    it('skips templates with a survey password using the reserved AAP token variable', async () => {
      const config = new ConfigReader(MOCK_JOB_TEMPLATE_CONFIG);
      const logger = mockServices.logger.mock();
      const childLogger = mockServices.logger.mock();
      logger.child.mockReturnValue(childLogger);
      const schedule = new PersistingTaskRunner();
      const reservedTemplate = {
        ...MOCK_JOB_TEMPLATE,
        id: 2,
        name: 'Reserved Token Template',
      };
      const reservedSurvey: ISurvey = {
        ...MOCK_SURVEY,
        spec: [
          {
            ...MOCK_SURVEY.spec![0],
            question_name: 'AAP token',
            variable: 'aapToken',
            type: 'password',
          },
        ],
      };
      mockAnsibleService.syncJobTemplates.mockResolvedValue([
        { job: reservedTemplate, survey: reservedSurvey, instanceGroup: [] },
        { job: MOCK_JOB_TEMPLATE, survey: null, instanceGroup: [] },
      ]);

      const provider = AAPJobTemplateProvider.fromConfig(
        config,
        mockAnsibleService,
        { logger, schedule },
      )[0];
      const connection: EntityProviderConnection = {
        applyMutation: jest.fn(),
        refresh: jest.fn(),
      };
      await provider.connect(connection);
      await (schedule.getTasks()[0].fn as () => Promise<void>)();

      const mutation = (connection.applyMutation as jest.Mock).mock.calls[0][0];
      expect(mutation.entities).toHaveLength(1);
      expect(mutation.entities[0].entity.metadata.aapJobTemplateId).toBe(1);
      expect(childLogger.warn).toHaveBeenCalledWith(
        expect.stringContaining(
          'Skipping job template 2 (Reserved Token Template)',
        ),
      );
      expect(provider.getLastSyncStatus()).toBe('success');
    });

    it('fails the sync when parsing a template throws an unexpected error', async () => {
      const config = new ConfigReader(MOCK_JOB_TEMPLATE_CONFIG);
      const logger = mockServices.logger.mock();
      const schedule = new PersistingTaskRunner();
      mockAnsibleService.syncJobTemplates.mockResolvedValue([
        {
          job: MOCK_JOB_TEMPLATE,
          survey: { ...MOCK_SURVEY, spec: [null] } as unknown as ISurvey,
          instanceGroup: [],
        },
      ]);

      const provider = AAPJobTemplateProvider.fromConfig(
        config,
        mockAnsibleService,
        { logger, schedule },
      )[0];
      await provider.connect({
        applyMutation: jest.fn(),
        refresh: jest.fn(),
      });

      await expect(
        (schedule.getTasks()[0].fn as () => Promise<void>)(),
      ).rejects.toThrow();
      expect(provider.getLastSyncStatus()).toBe('failure');
    });

    it('warns and keeps the first job template when catalog keys collide', async () => {
      const config = new ConfigReader(MOCK_JOB_TEMPLATE_CONFIG);
      const logger = mockServices.logger.mock();
      const childLogger = mockServices.logger.mock();
      logger.child.mockReturnValue(childLogger);
      const schedule = new PersistingTaskRunner();

      const duplicateJobTemplate = {
        ...MOCK_JOB_TEMPLATE,
        id: 99,
        name: 'Test Job Template',
        description: 'Same display name, different AAP id',
      };

      mockAnsibleService.syncJobTemplates.mockResolvedValue([
        {
          job: MOCK_JOB_TEMPLATE,
          survey: MOCK_SURVEY,
          instanceGroup: [],
        },
        {
          job: duplicateJobTemplate,
          survey: null,
          instanceGroup: [],
        },
      ]);

      const provider = AAPJobTemplateProvider.fromConfig(
        config,
        mockAnsibleService,
        {
          logger,
          schedule,
        },
      )[0];

      const entityProviderConnection: EntityProviderConnection = {
        applyMutation: jest.fn(),
        refresh: jest.fn(),
      };

      await provider.connect(entityProviderConnection);
      const taskDef = schedule.getTasks()[0];
      await (taskDef.fn as () => Promise<void>)();

      const mutation = (entityProviderConnection.applyMutation as jest.Mock)
        .mock.calls[0][0];
      expect(mutation.entities).toHaveLength(1);
      expect(mutation.entities[0].entity.metadata.aapJobTemplateId).toBe(1);
      expect(childLogger.warn).toHaveBeenCalledWith(
        expect.stringContaining('Skipped 1 duplicate catalog entity keys'),
      );
      expect(provider.getLastDuplicateEntityCount()).toBe(1);
    });

    it('should handle multiple job templates', async () => {
      const config = new ConfigReader(MOCK_JOB_TEMPLATE_CONFIG);
      const logger = mockServices.logger.mock();
      const schedule = new PersistingTaskRunner();

      const secondJobTemplate = {
        ...MOCK_JOB_TEMPLATE,
        id: 2,
        name: 'Second Job Template',
        description: 'Another test job template',
      };

      // Mock the service response with multiple job templates
      mockAnsibleService.syncJobTemplates.mockResolvedValue([
        {
          job: MOCK_JOB_TEMPLATE,
          survey: MOCK_SURVEY,
          instanceGroup: [],
        },
        {
          job: secondJobTemplate,
          survey: null,
          instanceGroup: [],
        },
      ]);

      const provider = AAPJobTemplateProvider.fromConfig(
        config,
        mockAnsibleService,
        {
          logger,
          schedule,
        },
      )[0];

      const entityProviderConnection: EntityProviderConnection = {
        applyMutation: jest.fn(),
        refresh: jest.fn(),
      };

      await provider.connect(entityProviderConnection);

      const taskDef = schedule.getTasks()[0];
      await (taskDef.fn as () => Promise<void>)();

      expect(entityProviderConnection.applyMutation).toHaveBeenCalledWith({
        type: 'full',
        entities: expect.arrayContaining([
          expect.objectContaining({
            entity: expect.objectContaining({
              metadata: expect.objectContaining({
                name: 'test-job-template',
                aapJobTemplateId: 1,
              }),
            }),
            locationKey: 'AAPJobTemplateProvider:development',
          }),
          expect.objectContaining({
            entity: expect.objectContaining({
              metadata: expect.objectContaining({
                name: 'second-job-template',
                aapJobTemplateId: 2,
              }),
            }),
            locationKey: 'AAPJobTemplateProvider:development',
          }),
        ]),
      });

      expect(
        (entityProviderConnection.applyMutation as jest.Mock).mock.calls[0][0]
          .entities,
      ).toHaveLength(2);
    });

    it('rejects the scheduled task and preserves the catalog on fetch errors', async () => {
      const config = new ConfigReader(MOCK_JOB_TEMPLATE_CONFIG);
      const logger = mockServices.logger.mock();
      const schedule = new PersistingTaskRunner();

      // Mock the service to throw an error
      mockAnsibleService.syncJobTemplates.mockRejectedValue(
        new Error('API Error: Failed to fetch job templates'),
      );

      const provider = AAPJobTemplateProvider.fromConfig(
        config,
        mockAnsibleService,
        {
          logger,
          schedule,
        },
      )[0];

      const entityProviderConnection: EntityProviderConnection = {
        applyMutation: jest.fn(),
        refresh: jest.fn(),
      };

      await provider.connect(entityProviderConnection);

      const taskDef = schedule.getTasks()[0];
      await expect((taskDef.fn as () => Promise<void>)()).rejects.toThrow(
        'API Error: Failed to fetch job templates',
      );

      // Should not call applyMutation when there's an error
      expect(entityProviderConnection.applyMutation).not.toHaveBeenCalled();
    });

    it('should throw error when not initialized', async () => {
      const config = new ConfigReader(MOCK_JOB_TEMPLATE_CONFIG);
      const logger = mockServices.logger.mock();
      const schedule = new PersistingTaskRunner();

      const provider = AAPJobTemplateProvider.fromConfig(
        config,
        mockAnsibleService,
        {
          logger,
          schedule,
        },
      )[0];

      // Try to run without connecting first
      await expect(provider.run()).rejects.toThrow('Not initialized');
    });

    it('should track sync state on successful run', async () => {
      const config = new ConfigReader(MOCK_JOB_TEMPLATE_CONFIG);
      const logger = mockServices.logger.mock();
      const schedule = new PersistingTaskRunner();

      mockAnsibleService.syncJobTemplates.mockResolvedValue([
        { job: MOCK_JOB_TEMPLATE, survey: null, instanceGroup: [] },
      ]);

      const provider = AAPJobTemplateProvider.fromConfig(
        config,
        mockAnsibleService,
        { logger, schedule },
      )[0];

      await provider.connect({
        applyMutation: jest.fn(),
        refresh: jest.fn(),
      });

      expect(provider.getIsSyncing()).toBe(false);
      expect(provider.getLastSyncStatus()).toBeNull();

      const result = await provider.run();

      expect(result).toBe(true);
      expect(provider.getIsSyncing()).toBe(false);
      expect(provider.getLastSyncStatus()).toBe('success');
      expect(provider.getLastSyncTime()).not.toBeNull();
      expect(provider.getLastFailedSyncTime()).toBeNull();
    });

    it('propagates fetch failures to the scheduler without mutating the catalog', async () => {
      const service = {
        ...mockAnsibleService,
        syncJobTemplates: jest.fn().mockResolvedValue([]),
      };
      const schedule = new PersistingTaskRunner();
      const provider = AAPJobTemplateProvider.fromConfig(
        new ConfigReader(MOCK_JOB_TEMPLATE_CONFIG),
        service,
        { logger: mockServices.logger.mock(), schedule },
      )[0];
      const connection = { applyMutation: jest.fn(), refresh: jest.fn() };
      const signals = { publish: jest.fn().mockResolvedValue(undefined) };
      provider.setSignals(signals);
      await provider.connect(connection);
      const runTask = schedule.getTasks()[0].fn as () => Promise<void>;

      await runTask();
      const lastSuccessfulSync = provider.getLastSyncTime();
      connection.applyMutation.mockClear();
      signals.publish.mockClear();
      const operations = provider.getSyncOperations();
      operations.reserve('failed-sync');
      const error = new Error('Job templates unavailable');
      service.syncJobTemplates.mockRejectedValueOnce(error);

      await expect(runTask()).rejects.toBe(error);

      expect(connection.applyMutation).not.toHaveBeenCalled();
      expect(provider.getIsSyncing()).toBe(false);
      expect(provider.getLastSyncStatus()).toBe('failure');
      expect(provider.getLastFailedSyncTime()).not.toBeNull();
      expect(provider.getLastSyncTime()).toBe(lastSuccessfulSync);
      expect(operations.snapshot()['failed-sync'].state).toBe('failure');
      expect(
        signals.publish.mock.calls.map(
          ([signal]) => signal.message.syncInProgress,
        ),
      ).toEqual([true, false]);

      await runTask();
      expect(provider.getLastSyncStatus()).toBe('success');
      expect(connection.applyMutation).toHaveBeenCalledTimes(1);
      expect(operations.snapshot()['failed-sync'].state).toBe('failure');
    });

    it('should expose taskId after connect', async () => {
      const config = new ConfigReader(MOCK_JOB_TEMPLATE_CONFIG);
      const logger = mockServices.logger.mock();
      const schedule = new PersistingTaskRunner();

      const provider = AAPJobTemplateProvider.fromConfig(
        config,
        mockAnsibleService,
        { logger, schedule },
      )[0];

      expect(provider.getTaskId()).toBeUndefined();

      await provider.connect({
        applyMutation: jest.fn(),
        refresh: jest.fn(),
      });

      expect(provider.getTaskId()).toBe(
        'AAPJobTemplateProvider:development:run',
      );
    });
  });

  describe('connect', () => {
    it('should connect and schedule the task', async () => {
      const config = new ConfigReader(MOCK_JOB_TEMPLATE_CONFIG);
      const logger = mockServices.logger.mock();
      const schedule = new PersistingTaskRunner();

      const provider = AAPJobTemplateProvider.fromConfig(
        config,
        mockAnsibleService,
        {
          logger,
          schedule,
        },
      )[0];

      const entityProviderConnection: EntityProviderConnection = {
        applyMutation: jest.fn(),
        refresh: jest.fn(),
      };

      await provider.connect(entityProviderConnection);

      expect(schedule.getTasks()).toHaveLength(1);
      expect(schedule.getTasks()[0].id).toEqual(
        'AAPJobTemplateProvider:development:run',
      );
    });
  });

  describe('configuration options', () => {
    it('should handle disabled survey configuration', async () => {
      const configWithDisabledSurvey = {
        ...MOCK_JOB_TEMPLATE_CONFIG,
        catalog: {
          providers: {
            rhaap: {
              development: {
                orgs: 'Default',
                sync: {
                  jobTemplates: {
                    surveyEnabled: false,
                    labels: [],
                  },
                },
              },
            },
          },
        },
      };

      const config = new ConfigReader(configWithDisabledSurvey);
      const logger = mockServices.logger.mock();
      const schedule = new PersistingTaskRunner();

      mockAnsibleService.syncJobTemplates.mockResolvedValue([
        {
          job: MOCK_JOB_TEMPLATE,
          survey: null,
          instanceGroup: [],
        },
      ]);

      const provider = AAPJobTemplateProvider.fromConfig(
        config,
        mockAnsibleService,
        {
          logger,
          schedule,
        },
      )[0];

      const entityProviderConnection: EntityProviderConnection = {
        applyMutation: jest.fn(),
        refresh: jest.fn(),
      };

      await provider.connect(entityProviderConnection);

      const taskDef = schedule.getTasks()[0];
      await (taskDef.fn as () => Promise<void>)();

      expect(mockAnsibleService.syncJobTemplates).toHaveBeenCalledWith(
        false, // surveyEnabled = false
        [], // empty jobTemplateLabels
        [], // jobTemplateExcludeLabels
        ['default'],
      );
    });

    it('should handle empty job templates response', async () => {
      const config = new ConfigReader(MOCK_JOB_TEMPLATE_CONFIG);
      const logger = mockServices.logger.mock();
      const schedule = new PersistingTaskRunner();

      // Mock empty response
      mockAnsibleService.syncJobTemplates.mockResolvedValue([]);

      const provider = AAPJobTemplateProvider.fromConfig(
        config,
        mockAnsibleService,
        {
          logger,
          schedule,
        },
      )[0];

      const entityProviderConnection: EntityProviderConnection = {
        applyMutation: jest.fn(),
        refresh: jest.fn(),
      };

      await provider.connect(entityProviderConnection);

      const taskDef = schedule.getTasks()[0];
      await (taskDef.fn as () => Promise<void>)();

      expect(entityProviderConnection.applyMutation).toHaveBeenCalledWith({
        type: 'full',
        entities: [],
      });
    });

    it('should handle job templates with instance groups', async () => {
      const config = new ConfigReader(MOCK_JOB_TEMPLATE_CONFIG);
      const logger = mockServices.logger.mock();
      const schedule = new PersistingTaskRunner();

      const mockInstanceGroups: InstanceGroup[] = [
        {
          id: 1,
          name: 'default',
          capacity: 100,
          consumed_capacity: 0,
          max_concurrent_jobs: 0,
          max_forks: 0,
          pod_spec_override: '',
          percent_capacity_remaining: 100.0,
          is_container_group: false,
          policy_instance_list: [],
          summary_fields: {
            object_roles: {
              admin_role: { description: 'Admin', name: 'Admin', id: 1 },
              update_role: { description: 'Update', name: 'Update', id: 2 },
              adhoc_role: { description: 'Adhoc', name: 'Adhoc', id: 3 },
              use_role: { description: 'Use', name: 'Use', id: 4 },
              read_role: { description: 'Read', name: 'Read', id: 5 },
            },
            user_capabilities: { edit: true, delete: false },
          },
        },
        {
          id: 2,
          name: 'production',
          capacity: 200,
          consumed_capacity: 0,
          max_concurrent_jobs: 0,
          max_forks: 0,
          pod_spec_override: '',
          percent_capacity_remaining: 100.0,
          is_container_group: false,
          policy_instance_list: [],
          summary_fields: {
            object_roles: {
              admin_role: { description: 'Admin', name: 'Admin', id: 1 },
              update_role: { description: 'Update', name: 'Update', id: 2 },
              adhoc_role: { description: 'Adhoc', name: 'Adhoc', id: 3 },
              use_role: { description: 'Use', name: 'Use', id: 4 },
              read_role: { description: 'Read', name: 'Read', id: 5 },
            },
            user_capabilities: { edit: true, delete: false },
          },
        },
      ];

      // Mock the service response with instance groups
      mockAnsibleService.syncJobTemplates.mockResolvedValue([
        {
          job: MOCK_JOB_TEMPLATE,
          survey: MOCK_SURVEY,
          instanceGroup: mockInstanceGroups,
        },
      ]);

      const provider = AAPJobTemplateProvider.fromConfig(
        config,
        mockAnsibleService,
        {
          logger,
          schedule,
        },
      )[0];

      const entityProviderConnection: EntityProviderConnection = {
        applyMutation: jest.fn(),
        refresh: jest.fn(),
      };

      await provider.connect(entityProviderConnection);

      const taskDef = schedule.getTasks()[0];
      expect(taskDef.id).toEqual('AAPJobTemplateProvider:development:run');

      // Execute the task
      await (taskDef.fn as () => Promise<void>)();

      expect(mockAnsibleService.syncJobTemplates).toHaveBeenCalledWith(
        true, // surveyEnabled
        ['test-label', 'production'], // jobTemplateLabels
        [], // jobTemplateExcludeLabels
        ['default'],
      );

      expect(entityProviderConnection.applyMutation).toHaveBeenCalledWith({
        type: 'full',
        entities: [
          {
            entity: expect.objectContaining({
              kind: 'Template',
              metadata: expect.objectContaining({
                name: 'test-job-template',
              }),
            }),
            locationKey: 'AAPJobTemplateProvider:development',
          },
        ],
      });
    });
  });

  describe('excludeLabels functionality', () => {
    const MOCK_CONFIG_WITH_EXCLUDE_LABELS = {
      catalog: {
        providers: {
          rhaap: {
            development: {
              orgs: 'Default',
              sync: {
                jobTemplates: {
                  enabled: true,
                  surveyEnabled: true,
                  labels: ['test-label', 'production'],
                  excludeLabels: ['deprecated', 'experimental'],
                  schedule: {
                    frequency: { minutes: 30 },
                    timeout: { minutes: 3 },
                  },
                },
              },
            },
          },
        },
      },
      ansible: {
        rhaap: {
          baseUrl: 'https://rhaap.test',
          token: 'testtoken',
          checkSSL: false,
        },
      },
    };

    it('should pass excludeLabels to syncJobTemplates', async () => {
      const config = new ConfigReader(MOCK_CONFIG_WITH_EXCLUDE_LABELS);
      const logger = mockServices.logger.mock();
      const schedule = new PersistingTaskRunner();

      const provider = AAPJobTemplateProvider.fromConfig(
        config,
        mockAnsibleService,
        {
          logger,
          schedule,
        },
      )[0];

      const entityProviderConnection: EntityProviderConnection = {
        applyMutation: jest.fn(),
        refresh: jest.fn(),
      };

      await provider.connect(entityProviderConnection);

      const taskDef = schedule.getTasks()[0];
      await (taskDef.fn as () => Promise<void>)();

      expect(mockAnsibleService.syncJobTemplates).toHaveBeenCalledWith(
        true, // surveyEnabled
        ['test-label', 'production'], // jobTemplateLabels
        ['deprecated', 'experimental'], // jobTemplateExcludeLabels
        ['default'],
      );
    });

    it('should handle empty excludeLabels', async () => {
      const configWithEmptyExcludeLabels = {
        ...MOCK_CONFIG_WITH_EXCLUDE_LABELS,
        catalog: {
          providers: {
            rhaap: {
              development: {
                orgs: 'Default',
                sync: {
                  jobTemplates: {
                    enabled: true,
                    surveyEnabled: true,
                    labels: ['test-label', 'production'],
                    excludeLabels: [],
                    schedule: {
                      frequency: { minutes: 30 },
                      timeout: { minutes: 3 },
                    },
                  },
                },
              },
            },
          },
        },
      };

      const config = new ConfigReader(configWithEmptyExcludeLabels);
      const logger = mockServices.logger.mock();
      const schedule = new PersistingTaskRunner();

      const provider = AAPJobTemplateProvider.fromConfig(
        config,
        mockAnsibleService,
        {
          logger,
          schedule,
        },
      )[0];

      const entityProviderConnection: EntityProviderConnection = {
        applyMutation: jest.fn(),
        refresh: jest.fn(),
      };

      await provider.connect(entityProviderConnection);

      const taskDef = schedule.getTasks()[0];
      await (taskDef.fn as () => Promise<void>)();

      expect(mockAnsibleService.syncJobTemplates).toHaveBeenCalledWith(
        true, // surveyEnabled
        ['test-label', 'production'], // jobTemplateLabels
        [], // empty jobTemplateExcludeLabels
        ['default'],
      );
    });

    it('should handle missing excludeLabels configuration', async () => {
      const configWithoutExcludeLabels = {
        catalog: {
          providers: {
            rhaap: {
              development: {
                orgs: 'Default',
                sync: {
                  jobTemplates: {
                    enabled: true,
                    surveyEnabled: true,
                    labels: ['test-label', 'production'],
                    // excludeLabels not specified
                    schedule: {
                      frequency: { minutes: 30 },
                      timeout: { minutes: 3 },
                    },
                  },
                },
              },
            },
          },
        },
        ansible: {
          rhaap: {
            baseUrl: 'https://rhaap.test',
            token: 'testtoken',
            checkSSL: false,
          },
        },
      };

      const config = new ConfigReader(configWithoutExcludeLabels);
      const logger = mockServices.logger.mock();
      const schedule = new PersistingTaskRunner();

      const provider = AAPJobTemplateProvider.fromConfig(
        config,
        mockAnsibleService,
        {
          logger,
          schedule,
        },
      )[0];

      const entityProviderConnection: EntityProviderConnection = {
        applyMutation: jest.fn(),
        refresh: jest.fn(),
      };

      await provider.connect(entityProviderConnection);

      const taskDef = schedule.getTasks()[0];
      await (taskDef.fn as () => Promise<void>)();

      expect(mockAnsibleService.syncJobTemplates).toHaveBeenCalledWith(
        true, // surveyEnabled
        ['test-label', 'production'], // jobTemplateLabels
        [], // default empty jobTemplateExcludeLabels
        ['default'],
      );
    });
  });

  describe('multi-org support', () => {
    const MULTI_ORG_JOB_CONFIG = {
      catalog: {
        providers: {
          rhaap: {
            development: {
              multiOrgEnabled: true,
              orgs: 'Default, Engineering',
              sync: {
                jobTemplates: {
                  enabled: true,
                  surveyEnabled: true,
                  schedule: {
                    frequency: { minutes: 30 },
                    timeout: { minutes: 3 },
                  },
                },
              },
            },
          },
        },
      },
      ansible: {
        rhaap: {
          baseUrl: 'https://rhaap.test',
          token: 'testtoken',
          checkSSL: false,
        },
      },
    };

    const createEngTemplate = (): IJobTemplate => ({
      ...MOCK_JOB_TEMPLATE,
      id: 2,
      name: 'Deploy Service',
      description: 'Deploy to engineering',
      organization: 2,
      summary_fields: {
        ...MOCK_JOB_TEMPLATE.summary_fields,
        organization: {
          id: 2,
          name: 'Engineering',
          description: 'Engineering org',
        },
      },
    });

    const createFinanceTemplate = (): IJobTemplate => ({
      ...MOCK_JOB_TEMPLATE,
      id: 3,
      name: 'Finance Report',
      description: 'Finance reporting job',
      organization: 3,
      summary_fields: {
        ...MOCK_JOB_TEMPLATE.summary_fields,
        organization: {
          id: 3,
          name: 'Finance',
          description: 'Finance org',
        },
      },
    });

    it('should filter templates to only configured organizations', async () => {
      const config = new ConfigReader(MULTI_ORG_JOB_CONFIG);
      const logger = mockServices.logger.mock();
      const schedule = new PersistingTaskRunner();

      mockAnsibleService.syncJobTemplates.mockResolvedValue([
        { job: MOCK_JOB_TEMPLATE, survey: null, instanceGroup: [] },
        { job: createEngTemplate(), survey: null, instanceGroup: [] },
        { job: createFinanceTemplate(), survey: null, instanceGroup: [] },
      ]);

      const provider = AAPJobTemplateProvider.fromConfig(
        config,
        mockAnsibleService,
        { schedule, logger },
      )[0];

      const entityProviderConnection: EntityProviderConnection = {
        applyMutation: jest.fn(),
        refresh: jest.fn(),
      };

      await provider.connect(entityProviderConnection);
      const taskDef = schedule.getTasks()[0];
      await (taskDef.fn as () => Promise<void>)();

      const call = (entityProviderConnection.applyMutation as jest.Mock).mock
        .calls[0][0];
      const templateNames = call.entities.map(
        (e: any) => e.entity.metadata?.name,
      );

      // Default and Engineering templates should be present
      expect(templateNames).toContain('aap-jt-1');
      expect(templateNames).toContain('aap-jt-2');
      // Finance template should be filtered out
      expect(templateNames).not.toContain('aap-jt-3');
      expect(call.entities).toHaveLength(2);
    });

    it('should use org-specific namespaces in multi-org mode', async () => {
      const config = new ConfigReader(MULTI_ORG_JOB_CONFIG);
      const logger = mockServices.logger.mock();
      const schedule = new PersistingTaskRunner();

      mockAnsibleService.syncJobTemplates.mockResolvedValue([
        { job: MOCK_JOB_TEMPLATE, survey: null, instanceGroup: [] },
        { job: createEngTemplate(), survey: null, instanceGroup: [] },
      ]);

      const provider = AAPJobTemplateProvider.fromConfig(
        config,
        mockAnsibleService,
        { schedule, logger },
      )[0];

      const entityProviderConnection: EntityProviderConnection = {
        applyMutation: jest.fn(),
        refresh: jest.fn(),
      };

      await provider.connect(entityProviderConnection);
      const taskDef = schedule.getTasks()[0];
      await (taskDef.fn as () => Promise<void>)();

      const call = (entityProviderConnection.applyMutation as jest.Mock).mock
        .calls[0][0];

      const defaultTemplate = call.entities.find(
        (e: any) => e.entity.metadata?.name === 'aap-jt-1',
      );
      expect(defaultTemplate.entity.metadata.namespace).toBe('aap-1');

      const engTemplate = call.entities.find(
        (e: any) => e.entity.metadata?.name === 'aap-jt-2',
      );
      expect(engTemplate.entity.metadata.namespace).toBe('aap-2');
    });

    it('should add org annotation and display name suffix in multi-org mode', async () => {
      const config = new ConfigReader(MULTI_ORG_JOB_CONFIG);
      const logger = mockServices.logger.mock();
      const schedule = new PersistingTaskRunner();

      mockAnsibleService.syncJobTemplates.mockResolvedValue([
        { job: MOCK_JOB_TEMPLATE, survey: null, instanceGroup: [] },
        { job: createEngTemplate(), survey: null, instanceGroup: [] },
      ]);

      const provider = AAPJobTemplateProvider.fromConfig(
        config,
        mockAnsibleService,
        { schedule, logger },
      )[0];

      const entityProviderConnection: EntityProviderConnection = {
        applyMutation: jest.fn(),
        refresh: jest.fn(),
      };

      await provider.connect(entityProviderConnection);
      const taskDef = schedule.getTasks()[0];
      await (taskDef.fn as () => Promise<void>)();

      const call = (entityProviderConnection.applyMutation as jest.Mock).mock
        .calls[0][0];

      const defaultTemplate = call.entities.find(
        (e: any) => e.entity.metadata?.name === 'aap-jt-1',
      );
      expect(defaultTemplate.entity.metadata.annotations).toHaveProperty(
        ['ansible.com/organization'],
        'Default',
      );
      expect(defaultTemplate.entity.metadata.title).toBe('Test Job Template');

      const engTemplate = call.entities.find(
        (e: any) => e.entity.metadata?.name === 'aap-jt-2',
      );
      expect(engTemplate.entity.metadata.annotations).toHaveProperty(
        ['ansible.com/organization'],
        'Engineering',
      );
      expect(engTemplate.entity.metadata.title).toBe('Deploy Service');
    });
  });
});
