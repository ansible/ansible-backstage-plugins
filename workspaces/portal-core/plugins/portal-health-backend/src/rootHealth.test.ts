import { createServiceFactory } from '@backstage/backend-plugin-api';
import { ServiceFactoryTester } from '@backstage/backend-test-utils';
import {
  PortalReadiness,
  portalReadinessServiceRef,
} from '@ansible/portal-plugin-node';
import { portalRootHealthServiceFactory } from './rootHealth';

it('keeps liveness independent while readiness follows lifecycle and required dependencies', async () => {
  const readiness = new PortalReadiness({
    requiredChecks: ['dependency'],
    cacheTtlMs: 0,
  });
  const tester = ServiceFactoryTester.from(portalRootHealthServiceFactory, {
    dependencies: [
      createServiceFactory({
        service: portalReadinessServiceRef,
        deps: {},
        factory: () => readiness,
      }),
    ],
  });
  const health = await tester.getSubject();
  const live = health.getLiveness();
  expect(live).toBeInstanceOf(Promise);
  expect(await live).toEqual({ status: 200, payload: { status: 'ok' } });
  expect(await health.getReadiness()).toEqual({
    status: 503,
    payload: { status: 'unavailable' },
  });
  readiness.markStarted();
  expect((await health.getReadiness()).status).toBe(503);
  readiness.register({
    id: 'dependency',
    check: jest.fn().mockResolvedValue(undefined),
  });
  expect(await health.getReadiness()).toEqual({
    status: 200,
    payload: { status: 'ok' },
  });
  readiness.markStopping();
  expect((await health.getReadiness()).status).toBe(503);
  expect((await health.getLiveness()).status).toBe(200);
});

it('returns a minimal unavailable result when aggregation fails unexpectedly', async () => {
  const readiness = new PortalReadiness({ requiredChecks: [] });
  jest
    .spyOn(readiness, 'snapshot')
    .mockRejectedValueOnce(new Error('private internal detail'));
  const tester = ServiceFactoryTester.from(portalRootHealthServiceFactory, {
    dependencies: [
      createServiceFactory({
        service: portalReadinessServiceRef,
        deps: {},
        factory: () => readiness,
      }),
    ],
  });
  const health = await tester.getSubject();
  expect(await health.getReadiness()).toEqual({
    status: 503,
    payload: { status: 'unavailable' },
  });
});
