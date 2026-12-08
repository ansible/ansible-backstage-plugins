/** @jest-environment node */
import { AAPClient } from '@ansible/aap-node';
import {
  mockCredentials,
  mockServices,
  startTestBackend,
} from '@backstage/backend-test-utils';
import request from 'supertest';
import aapBackend from './index';

const accessPath = '/api/aap/user-job-template-access';
const alice = mockCredentials.user.header('user:default/alice');

function startBackend(enforceTemplateAccess: boolean) {
  return startTestBackend({
    features: [
      aapBackend,
      mockServices.httpAuth.factory({
        defaultCredentials: mockCredentials.none(),
      }),
      mockServices.rootConfig.factory({
        data: {
          ansible: {
            rhaap: {
              baseUrl: 'https://controller.example.test',
              token: 'mock-service-token',
              enforceTemplateAccess,
            },
          },
        },
      }),
    ],
  });
}

afterEach(() => jest.restoreAllMocks());

it('registers the protected access endpoint through the AAP loader without an OAuth provider', async () => {
  jest.spyOn(AAPClient.prototype, 'fetchProfile').mockResolvedValue({
    provider: 'rhaap',
    id: '12',
    username: 'alice',
    displayName: 'Alice',
  });
  jest
    .spyOn(AAPClient.prototype, 'getVisibleJobTemplateIds')
    .mockResolvedValue([12]);
  const backend = await startBackend(true);
  try {
    const api = request(backend.server);
    await api.get(accessPath).expect(401);
    await api
      .post(accessPath)
      .set('Authorization', mockCredentials.service.header())
      .expect(403);
    await api
      .post(accessPath)
      .set('Authorization', alice)
      .set('X-RHAAP-Access-Token', 'mock-controller-token')
      .expect('Cache-Control', 'no-store')
      .expect(204);
    const snapshot = await api
      .get(accessPath)
      .set('Authorization', alice)
      .expect('Cache-Control', 'no-store')
      .expect(200);
    expect(snapshot.body).toEqual({ ids: [12] });
  } finally {
    await backend.stop();
  }
});

it('leaves the access endpoint unregistered when enforcement is disabled', async () => {
  const backend = await startBackend(false);
  try {
    const response = await request(backend.server)
      .get(accessPath)
      .set('Authorization', alice);
    expect(response.status).toBe(404);
  } finally {
    await backend.stop();
  }
});
