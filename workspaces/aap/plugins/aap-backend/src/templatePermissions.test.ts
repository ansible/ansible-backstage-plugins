import { jest } from '@jest/globals';
import type { PermissionsService } from '@backstage/backend-plugin-api';
import {
  mockCredentials,
  mockServices,
  ServiceFactoryTester,
} from '@backstage/backend-test-utils';
import { CatalogClient } from '@backstage/catalog-client';
import { catalogEntityReadPermission } from '@backstage/plugin-catalog-common/alpha';
import { AuthorizeResult } from '@backstage/plugin-permission-common';
import {
  createTemplatePermissions,
  templatePermissionsServiceFactory,
} from './templatePermissions';

const read = { permission: catalogEntityReadPermission };
const allow = { result: AuthorizeResult.ALLOW } as const;
const deny = { result: AuthorizeResult.DENY } as const;
const alice = mockCredentials.user('user:default/alice');
const bob = mockCredentials.user('user:default/bob');

function setup() {
  const authorize = jest.fn<PermissionsService['authorize']>();
  const authorizeConditional = jest
    .fn<PermissionsService['authorizeConditional']>()
    .mockResolvedValue([allow]);
  const loadTemplateIds = jest.fn(async credentials => {
    if (credentials === alice) return [12];
    if (credentials === bob) return [34];
    throw new Error('Controller unavailable');
  });
  const permissions = createTemplatePermissions({
    delegate: { authorize, authorizeConditional },
    loadTemplateIds,
    readVisibleEntityRefs: async refs =>
      new Set(refs.filter(ref => ref.endsWith('/visible'))),
    isUser: credentials => mockServices.auth().isPrincipal(credentials, 'user'),
  });
  return { authorize, authorizeConditional, loadTemplateIds, permissions };
}

describe('AAP template permissions', () => {
  it('checks definitive Catalog reads against the same visible entities', async () => {
    const { authorize, permissions } = setup();
    authorize.mockResolvedValue([allow, allow]);
    await expect(
      permissions.authorize(
        [
          { ...read, resourceRef: 'template:default/visible' },
          { ...read, resourceRef: 'template:default/hidden' },
        ],
        { credentials: alice },
      ),
    ).resolves.toEqual([allow, deny]);
  });
  it('composes each user’s Controller template IDs with existing RBAC conditions', async () => {
    const { authorize, authorizeConditional, permissions } = setup();
    authorize.mockResolvedValue([allow]);
    const existing = {
      rule: 'IS_ENTITY_OWNER',
      resourceType: 'catalog-entity',
      params: { claims: ['group:default/team'] },
    };
    authorizeConditional.mockResolvedValue([
      {
        result: AuthorizeResult.CONDITIONAL,
        pluginId: 'catalog',
        resourceType: 'catalog-entity',
        conditions: existing,
      },
    ]);
    for (const [credentials, id] of [
      [alice, 12],
      [bob, 34],
    ] as const) {
      await expect(
        permissions.authorizeConditional([read], { credentials }),
      ).resolves.toEqual([
        expect.objectContaining({
          conditions: {
            allOf: [
              existing,
              expect.objectContaining({
                anyOf: expect.arrayContaining([
                  {
                    rule: 'AAP_JOB_TEMPLATE_ID_IN',
                    resourceType: 'catalog-entity',
                    params: { ids: [id] },
                  },
                ]),
              }),
            ],
          },
        }),
      ]);
    }
  });

  it('allows Git templates when Controller cannot be reached and the user can view templates', async () => {
    const { authorize, loadTemplateIds, permissions } = setup();
    authorize.mockResolvedValue([allow]);
    loadTemplateIds.mockRejectedValue(new Error('Controller unavailable'));
    await expect(
      permissions.authorizeConditional([read], { credentials: alice }),
    ).resolves.toEqual([
      expect.objectContaining({
        conditions: {
          anyOf: [
            {
              not: {
                rule: 'IS_ENTITY_KIND',
                resourceType: 'catalog-entity',
                params: { kinds: ['Template'] },
              },
            },
            {
              not: {
                rule: 'HAS_METADATA',
                resourceType: 'catalog-entity',
                params: { key: 'aapJobTemplateId' },
              },
            },
          ],
        },
      }),
    ]);
  });

  it('hides only AAP templates when the user lacks the AAP Templates view permission', async () => {
    const { authorize, loadTemplateIds, permissions } = setup();
    authorize.mockResolvedValue([deny]);
    await expect(
      permissions.authorizeConditional([read], { credentials: alice }),
    ).resolves.toEqual([
      expect.objectContaining({
        conditions: {
          anyOf: [
            {
              not: {
                rule: 'IS_ENTITY_KIND',
                resourceType: 'catalog-entity',
                params: { kinds: ['Template'] },
              },
            },
            {
              not: {
                rule: 'HAS_METADATA',
                resourceType: 'catalog-entity',
                params: { key: 'aapJobTemplateId' },
              },
            },
          ],
        },
      }),
    ]);
    expect(loadTemplateIds).not.toHaveBeenCalled();
  });

  it('preserves RBAC denials and service access', async () => {
    const { authorize, authorizeConditional, loadTemplateIds, permissions } =
      setup();
    authorizeConditional.mockResolvedValueOnce([deny]);
    await expect(
      permissions.authorizeConditional([read], { credentials: alice }),
    ).resolves.toEqual([deny]);
    await expect(
      permissions.authorizeConditional([read], {
        credentials: mockCredentials.service(),
      }),
    ).resolves.toEqual([allow]);
    expect(authorize).not.toHaveBeenCalled();
    expect(loadTemplateIds).not.toHaveBeenCalled();
  });
});

describe('template permissions service factory', () => {
  const aapUrl = 'https://portal.test/api/aap';
  const accessUrl = `${aapUrl}/user-job-template-access`;

  function createTester() {
    const logger = mockServices.logger.mock();
    const tester = ServiceFactoryTester.from(
      templatePermissionsServiceFactory,
      {
        dependencies: [
          logger.factory,
          mockServices.discovery.mock({
            getBaseUrl: pluginId =>
              Promise.resolve(`https://portal.test/api/${pluginId}`),
          }).factory,
        ],
      },
    );
    return { tester, logger };
  }

  afterEach(() => jest.restoreAllMocks());

  it('retains the standard permission service outside Catalog and Search', async () => {
    const { tester } = createTester();
    const fetch = jest.spyOn(globalThis, 'fetch');
    const permissions = await tester.getSubject('scaffolder');

    await expect(
      permissions.authorizeConditional([read], { credentials: alice }),
    ).resolves.toEqual([allow]);
    expect(fetch).not.toHaveBeenCalled();
  });

  it('uses IDs returned for the current user to filter Catalog templates', async () => {
    const { tester } = createTester();
    const permissions = await tester.getSubject('catalog');
    const fetch = jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(Response.json({ ids: [12] }));

    await expect(
      permissions.authorizeConditional([read], { credentials: alice }),
    ).resolves.toEqual([
      expect.objectContaining({
        conditions: {
          anyOf: expect.arrayContaining([
            {
              rule: 'AAP_JOB_TEMPLATE_ID_IN',
              resourceType: 'catalog-entity',
              params: { ids: [12] },
            },
          ]),
        },
      }),
    ]);
    expect(fetch).toHaveBeenCalledWith(accessUrl, {
      headers: {
        Authorization: `Bearer ${mockCredentials.service.token({
          onBehalfOf: alice,
          targetPluginId: 'aap',
        })}`,
      },
      signal: expect.any(AbortSignal),
    });
  });

  it.each([
    ['an AAP endpoint error', () => new Response(null, { status: 503 })],
    ['a malformed response', () => Response.json({ ids: null })],
    ['an invalid template ID', () => Response.json({ ids: ['12'] })],
  ] as const)(
    'omits Controller templates after %s',
    async (_scenario, makeResponse) => {
      const { tester, logger } = createTester();
      const permissions = await tester.getSubject('catalog');
      jest.spyOn(globalThis, 'fetch').mockResolvedValueOnce(makeResponse());

      await expect(
        permissions.authorizeConditional([read], { credentials: alice }),
      ).resolves.toEqual([
        expect.objectContaining({
          conditions: {
            anyOf: [
              {
                not: {
                  rule: 'IS_ENTITY_KIND',
                  resourceType: 'catalog-entity',
                  params: { kinds: ['Template'] },
                },
              },
              {
                not: {
                  rule: 'HAS_METADATA',
                  resourceType: 'catalog-entity',
                  params: { key: 'aapJobTemplateId' },
                },
              },
            ],
          },
        }),
      ]);
      expect(logger.warn).toHaveBeenCalledTimes(1);
    },
  );

  it('checks each Search result using the user’s Catalog credentials', async () => {
    const { tester } = createTester();
    const permissions = await tester.getSubject('search');
    const visible = 'template:default/visible';
    const hidden = 'template:default/hidden';
    const catalog = jest
      .spyOn(CatalogClient.prototype, 'getEntitiesByRefs')
      .mockResolvedValueOnce({
        items: [
          {
            apiVersion: 'scaffolder.backstage.io/v1beta3',
            kind: 'Template',
            metadata: { name: 'visible' },
          },
          undefined,
        ],
      });

    await expect(
      permissions.authorize(
        [
          { ...read, resourceRef: visible },
          { ...read, resourceRef: hidden },
          { ...read, resourceRef: visible },
        ],
        { credentials: alice },
      ),
    ).resolves.toEqual([allow, deny, allow]);
    expect(catalog).toHaveBeenCalledWith(
      { entityRefs: [visible, hidden] },
      {
        token: mockCredentials.service.token({
          onBehalfOf: alice,
          targetPluginId: 'catalog',
        }),
      },
    );
  });
});
