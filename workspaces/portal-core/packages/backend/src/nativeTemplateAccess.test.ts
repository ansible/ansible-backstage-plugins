/** @jest-environment node */
import aapBackend from '@ansible/aap-backend';
import { AAPClient } from '@ansible/aap-node';
import { templatesViewPermission } from '@ansible/aap-common/permissions';
import aapAuth from '@ansible/backstage-plugin-auth-backend-module-rhaap-provider';
import catalogAap, {
  resetCatalogModuleSliceGuardForTests,
} from '@ansible/backstage-plugin-catalog-backend-module-aap';
import {
  coreServices,
  createBackendModule,
  createServiceFactory,
} from '@backstage/backend-plugin-api';
import {
  mockCredentials,
  mockServices,
  startTestBackend,
} from '@backstage/backend-test-utils';
import { type Entity } from '@backstage/catalog-model';
import authBackend from '@backstage/plugin-auth-backend';
import catalogBackend from '@backstage/plugin-catalog-backend';
import { catalogProcessingExtensionPoint } from '@backstage/plugin-catalog-node';
import scaffolderEntityModel from '@backstage/plugin-catalog-backend-module-scaffolder-entity-model';
import permissionBackend from '@backstage/plugin-permission-backend';
import { AuthorizeResult } from '@backstage/plugin-permission-common';
import { policyExtensionPoint } from '@backstage/plugin-permission-node/alpha';
import scaffolderBackend from '@backstage/plugin-scaffolder-backend';
import { signalsServiceRef } from '@backstage/plugin-signals-node';
import request from 'supertest';

function template(name: string, id?: number): Entity {
  return {
    apiVersion: 'scaffolder.backstage.io/v1beta3',
    kind: 'Template',
    metadata: {
      name,
      annotations: {
        'backstage.io/managed-by-location': `url:https://example.test/${name}.yaml`,
        'backstage.io/managed-by-origin-location': `url:https://example.test/${name}.yaml`,
      },
      ...(id === undefined ? {} : { aapJobTemplateId: id }),
    },
    spec: {
      owner: 'user:default/alice',
      type: 'automation',
      parameters: [],
      steps: [{ id: 'log', action: 'debug:log', input: { message: 'test' } }],
    },
  };
}

const fixtures = createBackendModule({
  pluginId: 'catalog',
  moduleId: 'test-templates',
  register(reg) {
    reg.registerInit({
      deps: { processing: catalogProcessingExtensionPoint },
      async init({ processing }) {
        processing.addEntityProvider({
          getProviderName: () => 'test-templates',
          async connect(connection) {
            await connection.applyMutation({
              type: 'full',
              entities: [
                template('alice-controller', 12),
                template('bob-controller', 34),
                template('git'),
              ].map(entity => ({
                entity,
                locationKey: 'test-templates',
              })),
            });
          },
        });
      },
    });
  },
});

const hostPolicy = createBackendModule({
  pluginId: 'permission',
  moduleId: 'test-policy',
  register(reg) {
    reg.registerInit({
      deps: { policy: policyExtensionPoint },
      async init({ policy }) {
        policy.setPolicy({
          async handle({ permission }, user) {
            const deny =
              permission.name === templatesViewPermission.name &&
              user?.info.userEntityRef === 'user:default/denied';
            return {
              result: deny ? AuthorizeResult.DENY : AuthorizeResult.ALLOW,
            };
          },
        });
      },
    });
  },
});

const authWithDelegatedUsers = createServiceFactory({
  service: coreServices.auth,
  deps: { plugin: coreServices.pluginMetadata },
  factory({ plugin }) {
    const pluginId = plugin.getId();
    const auth = mockServices.auth({ pluginId });
    const getPluginRequestToken = auth.getPluginRequestToken.bind(auth);
    const getLimitedUserToken = auth.getLimitedUserToken.bind(auth);
    // The test AuthService drops the actor from on-behalf-of tokens.
    auth.getPluginRequestToken = async options => {
      if (!auth.isPrincipal(options.onBehalfOf, 'user'))
        return getPluginRequestToken(options);
      const { userEntityRef, actor } = options.onBehalfOf.principal;
      const session = actor?.subject.split('/')[1] ?? '';
      return {
        token: mockCredentials.user.token(userEntityRef, {
          actor: { subject: `plugin:${pluginId}/${session}` },
        }),
      };
    };
    auth.getLimitedUserToken = async credentials => {
      const limited = await getLimitedUserToken(credentials);
      const session = credentials.principal.actor?.subject.split('/')[1] ?? '';
      return { ...limited, token: `${limited.token}/${session}` };
    };
    return auth;
  },
});

it('enforces the same per-user access on Catalog, wizard schemas, and new tasks', async () => {
  resetCatalogModuleSliceGuardForTests();
  const fetchProfile = jest
    .spyOn(AAPClient.prototype, 'fetchProfile')
    .mockImplementation(async token => ({
      provider: 'rhaap',
      id: token === 'alice' ? '12' : '34',
      username: token,
      displayName: token,
    }));
  const getVisibleJobTemplateIds = jest
    .spyOn(AAPClient.prototype, 'getVisibleJobTemplateIds')
    .mockImplementation(async token => [token === 'alice' ? 12 : 34]);
  try {
    const backend = await startTestBackend({
      features: [
        aapBackend,
        aapAuth,
        authBackend,
        catalogAap,
        catalogBackend,
        scaffolderEntityModel,
        scaffolderBackend,
        permissionBackend,
        hostPolicy,
        fixtures,
        authWithDelegatedUsers,
        createServiceFactory({
          service: signalsServiceRef,
          deps: {},
          factory: () => ({ publish: async () => undefined }),
        }),
        mockServices.rootConfig.factory({
          data: {
            auth: { environment: 'development' },
            app: { baseUrl: 'http://localhost:3000' },
            ansible: {
              rhaap: {
                baseUrl: 'https://aap.example.test',
                token: 'service-token',
                enforceTemplateAccess: true,
              },
            },
            backend: { baseUrl: 'http://localhost:7007' },
            catalog: { rules: [{ allow: ['Template'] }] },
            permission: { enabled: true },
          },
        }),
      ],
    });
    try {
      const api = request(backend.server);
      const auth = (user: string) =>
        mockCredentials.user.header(`user:default/${user}`);
      const list = '/api/catalog/entities/by-query';
      const access = '/api/aap/user-job-template-access';
      const detail = (name: string) =>
        `/api/catalog/entities/by-name/template/default/${name}`;
      const schema = (name: string) =>
        `/api/scaffolder/v2/templates/default/template/${name}/parameter-schema`;
      const task = (name: string, user: string) =>
        api
          .post('/api/scaffolder/v2/tasks')
          .set('Authorization', auth(user))
          .send({ templateRef: `template:default/${name}`, values: {} });

      await api
        .post(access)
        .set('Authorization', auth('alice'))
        .set('X-RHAAP-Access-Token', 'alice')
        .expect(204);
      await api
        .post(access)
        .set('Authorization', auth('bob'))
        .set('X-RHAAP-Access-Token', 'bob')
        .expect(204);

      // Catalog providers submit mutations before stitching completes.
      let stitched = false;
      for (let attempt = 0; attempt < 50; attempt++) {
        const pending = await api
          .get(list)
          .set('Authorization', mockCredentials.service.header());
        if (pending.body.totalItems === 3) {
          stitched = true;
          break;
        }
        await new Promise(resolve => setTimeout(resolve, 100));
      }
      expect(stitched).toBe(true);
      for (const [user, visible, hidden] of [
        ['alice', 'alice-controller', 'bob-controller'],
        ['bob', 'bob-controller', 'alice-controller'],
      ]) {
        const visibleTemplates = await api
          .get(list)
          .query({ filter: 'kind=template' })
          .set('Authorization', auth(user));
        expect({
          status: visibleTemplates.status,
          body: visibleTemplates.body,
        }).toMatchObject({ status: 200, body: { items: expect.any(Array) } });
        expect(
          visibleTemplates.body.items
            .map((entity: Entity) => entity.metadata.name)
            .sort(),
        ).toEqual([visible, 'git']);
        expect(visibleTemplates.body.totalItems).toBe(2);
        await api
          .get(detail(visible))
          .set('Authorization', auth(user))
          .expect(200);
        await api
          .get(detail(hidden))
          .set('Authorization', auth(user))
          .expect(404);
        await api
          .get(schema(visible))
          .set('Authorization', auth(user))
          .expect(200);
        await api
          .get(schema(hidden))
          .set('Authorization', auth(user))
          .expect(404);
        await task(hidden, user).expect(404);
      }
      await task('alice-controller', 'alice').expect(201);
      const renewedAlice = `Bearer ${mockCredentials.user.token(
        'user:default/alice',
        { actor: { subject: 'plugin:app/renewed-token' } },
      )}`;
      await api
        .get(detail('alice-controller'))
        .set('Authorization', renewedAlice)
        .expect(404);
      await api
        .post(access)
        .set('Authorization', renewedAlice)
        .set('X-RHAAP-Access-Token', 'alice')
        .expect(204);
      await api
        .get(detail('alice-controller'))
        .set('Authorization', renewedAlice)
        .expect(200);
      const otherAliceSession = `Bearer ${mockCredentials.user.token(
        'user:default/alice',
        { actor: { subject: 'plugin:app/other-session' } },
      )}`;
      await api
        .get(schema('alice-controller'))
        .set('Authorization', otherAliceSession)
        .expect(404);
      await api
        .get(schema('git'))
        .set('Authorization', otherAliceSession)
        .expect(200);
      await api
        .get(schema('git'))
        .set('Authorization', auth('denied'))
        .expect(200);
      for (const name of ['alice-controller', 'bob-controller']) {
        await api
          .get(detail(name))
          .set('Authorization', auth('denied'))
          .expect(404);
        await api
          .get(schema(name))
          .set('Authorization', auth('denied'))
          .expect(404);
      }
      await api
        .post(access)
        .set('Authorization', auth('bob'))
        .set('X-RHAAP-Access-Token', 'alice')
        .expect(401);
      await api
        .get(detail('alice-controller'))
        .set('Authorization', auth('bob'))
        .expect(404);

      getVisibleJobTemplateIds.mockRejectedValueOnce(
        new Error('Controller unavailable'),
      );
      await api
        .post(access)
        .set('Authorization', auth('alice'))
        .set('X-RHAAP-Access-Token', 'alice')
        .expect(502);
      await api
        .get(schema('alice-controller'))
        .set('Authorization', auth('alice'))
        .expect(404);
      await api
        .get(schema('git'))
        .set('Authorization', auth('alice'))
        .expect(200);

      let finishRefresh: (result: number[]) => void = () => {};
      const slowResult = new Promise<number[]>(resolve => {
        finishRefresh = resolve;
      });
      const started = new Promise<void>(resolve => {
        getVisibleJobTemplateIds.mockImplementationOnce(async () => {
          resolve();
          return slowResult;
        });
      });
      const slowRequest = api
        .post(access)
        .set('Authorization', auth('alice'))
        .set('X-RHAAP-Access-Token', 'alice')
        .then(response => response.status);
      await started;
      await api.post(access).set('Authorization', auth('alice')).expect(204);
      finishRefresh([12]);
      await expect(slowRequest).resolves.toBe(204);
      await api
        .get(schema('alice-controller'))
        .set('Authorization', auth('alice'))
        .expect(404);
    } finally {
      await backend.stop();
    }
  } finally {
    fetchProfile.mockRestore();
    getVisibleJobTemplateIds.mockRestore();
    resetCatalogModuleSliceGuardForTests();
  }
}, 15_000);
