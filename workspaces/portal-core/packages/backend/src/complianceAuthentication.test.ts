/** @jest-environment node */
import {
  mockCredentials,
  mockServices,
  startTestBackend,
} from '@backstage/backend-test-utils';
import compliance from '@ansible/plugin-compliance-backend';
import request from 'supertest';

const started: Awaited<ReturnType<typeof startTestBackend>>[] = [];
afterEach(async () => {
  await Promise.all(started.splice(0).map(backend => backend.stop()));
});

it.each([false, true])(
  'requires credentials on Compliance APIs independently of RBAC (enabled=%s)',
  async enabled => {
    const backend = await startTestBackend({
      features: [
        compliance,
        mockServices.httpAuth.factory({
          defaultCredentials: mockCredentials.none(),
        }),
        mockServices.rootConfig.factory({
          data: {
            permission: { enabled },
            ansible: {
              compliance: { enabled: true },
              rhaap: {
                baseUrl: 'https://aap.example.test',
                token: 'test-service-token',
              },
            },
          },
        }),
      ],
    });
    started.push(backend);
    const api = request(backend.server);
    for (const path of ['/api/compliance/health', '/api/compliance/profiles']) {
      await api.get(path).expect(401);
      await api
        .get(path)
        .set('Authorization', mockCredentials.user.invalidHeader())
        .expect(401);
      await api
        .get(path)
        .set('Authorization', mockCredentials.service.invalidHeader())
        .expect(401);
    }
    for (const header of [
      mockCredentials.user.header(),
      mockCredentials.service.header(),
    ]) {
      const result = await api
        .get('/api/compliance/health')
        .set('Authorization', header)
        .expect(200);
      expect(result.body.status).toBe('ok');
    }
  },
);
