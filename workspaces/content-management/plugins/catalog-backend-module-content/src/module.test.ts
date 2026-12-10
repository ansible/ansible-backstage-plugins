/** @jest-environment node */
import request from 'supertest';
import {
  mockCredentials,
  startTestBackend,
} from '@backstage/backend-test-utils';
import catalogBackend from '@backstage/plugin-catalog-backend';
import { automationContentPermissions } from '@ansible/automation-content-common/permissions';
import { catalogModuleContent } from './module';

it('leaves Content Management permission registration to automation-content', async () => {
  const backend = await startTestBackend({
    features: [catalogBackend, catalogModuleContent],
  });
  try {
    const response = await request(backend.server)
      .get('/api/catalog/.well-known/backstage/permissions/metadata')
      .set('Authorization', mockCredentials.service.header())
      .expect(200);
    expect(response.body.permissions).toEqual(expect.any(Array));
    const registered = response.body.permissions.map(
      (permission: { name: string }) => permission.name,
    );
    for (const permission of automationContentPermissions) {
      expect(registered).not.toContain(permission.name);
    }
  } finally {
    await backend.stop();
  }
});
