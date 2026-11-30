/**
 * @jest-environment node
 */
import express from 'express';
import request from 'supertest';
import { ConfigReader } from '@backstage/config';
import { mockServices } from '@backstage/backend-test-utils';
import { AuthorizeResult } from '@backstage/plugin-permission-common';
import contentDevelopmentLoader from '..';
import { catalogModuleEeBuild } from './module';

it('includes exactly one EE build module in the existing Content Development loader', async () => {
  const features = await (contentDevelopmentLoader as any).loader({});
  expect(
    features.filter((feature: unknown) => feature === catalogModuleEeBuild),
  ).toHaveLength(1);
});

it('mounts the existing catalog URL and preserves caller and permission checks', async () => {
  const httpAuth = mockServices.httpAuth.mock();
  const auth = mockServices.auth.mock();
  const permissions = mockServices.permissions.mock();
  const userCredentials = {
    $$type: '@backstage/BackstageCredentials' as const,
    principal: { type: 'user' as const, userEntityRef: 'user:default/alice' },
    expiresAt: undefined,
  };
  httpAuth.credentials.mockResolvedValue(userCredentials);
  permissions.authorize.mockImplementation(async queries =>
    queries.map(() => ({ result: AuthorizeResult.ALLOW })),
  );
  permissions.authorizeConditional.mockImplementation(async queries =>
    queries.map(() => ({ result: AuthorizeResult.ALLOW })),
  );
  const router = express.Router();
  const registration = (catalogModuleEeBuild as any).getRegistrations()[0];
  await registration.init.func({
    httpRouter: { use: (mounted: express.Router) => router.use(mounted) },
    httpAuth,
    auth,
    permissions,
    logger: mockServices.logger.mock(),
    discovery: mockServices.discovery.mock(),
    config: new ConfigReader({
      backend: {
        auth: { externalAccess: [{ options: { subject: 'builder' } }] },
      },
    }),
  });
  const app = express().use('/api/catalog', router);
  const url = '/api/catalog/ansible/ee/build';
  // A permitted caller reaches the original validation without a network request.
  await request(app).post(url).send({}).expect(400);
  expect(permissions.authorize).toHaveBeenCalledWith(
    [
      {
        permission: {
          type: 'basic',
          name: 'ansible.execution-environments.view',
          attributes: {},
        },
      },
    ],
    { credentials: userCredentials },
  );
  expect(permissions.authorizeConditional).toHaveBeenCalledWith(
    [
      expect.objectContaining({
        permission: expect.objectContaining({ name: 'catalog.entity.read' }),
      }),
    ],
    { credentials: userCredentials },
  );
  permissions.authorize.mockResolvedValue([{ result: AuthorizeResult.DENY }]);
  await request(app).post(url).send({}).expect(403);
  permissions.authorize.mockResolvedValue([{ result: AuthorizeResult.ALLOW }]);
  httpAuth.credentials.mockRejectedValueOnce(new Error('No credentials'));
  await request(app).post(url).send({}).expect(401);
  auth.isPrincipal.mockReturnValue(true);
  httpAuth.credentials.mockResolvedValue({
    $$type: '@backstage/BackstageCredentials',
    principal: { type: 'service', subject: 'untrusted' },
    expiresAt: undefined,
  });
  await request(app).post(url).send({}).expect(403);
  httpAuth.credentials.mockResolvedValue({
    $$type: '@backstage/BackstageCredentials',
    principal: { type: 'service', subject: 'builder' },
    expiresAt: undefined,
  });
  await request(app).post(url).send({}).expect(400);
});
