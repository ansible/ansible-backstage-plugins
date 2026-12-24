import {
  createServiceFactory,
  createServiceRef,
} from '@backstage/backend-plugin-api';
import {
  mockServices,
  ServiceFactoryTester,
} from '@backstage/backend-test-utils';
import {
  PortalReadiness,
  portalReadinessServiceRef,
  createPortalReadinessServiceFactory,
} from './readiness';

afterEach(() => jest.useRealTimers());

it('applies configured deadlines and cache policy and binds startup and shutdown', async () => {
  jest.useFakeTimers();
  const lifecycle = mockServices.rootLifecycle.mock();
  const tester = ServiceFactoryTester.from(
    createPortalReadinessServiceFactory({
      defaultRequiredChecks: ['dependency'],
    }),
    {
      dependencies: [
        lifecycle.factory,
        mockServices.rootConfig.factory({
          data: {
            portal: { health: { readiness: { timeoutMs: 20, cacheTtlMs: 0 } } },
          },
        }),
      ],
    },
  );
  const readiness = await tester.getSubject();
  expect((await readiness.snapshot()).ready).toBe(false);
  expect(lifecycle.addStartupHook).toHaveBeenCalledTimes(1);
  await lifecycle.addStartupHook.mock.calls[0][0]();
  expect(await readiness.snapshot()).toEqual({
    ready: false,
    checks: { dependency: 'unregistered' },
  });
  const check = jest.fn().mockResolvedValue(undefined);
  readiness.register({ id: 'dependency', check });
  expect((await readiness.snapshot()).ready).toBe(true);
  expect((await readiness.snapshot()).ready).toBe(true);
  expect(check).toHaveBeenCalledTimes(2);

  check.mockImplementationOnce(() => new Promise(() => {}));
  const timedOut = readiness.snapshot();
  await jest.advanceTimersByTimeAsync(20);
  expect((await timedOut).ready).toBe(false);
  expect(check.mock.calls[2][0].aborted).toBe(true);
  check.mockImplementationOnce(() => new Promise(() => {}));
  const stopping = readiness.snapshot();
  await Promise.resolve();
  expect(lifecycle.addBeforeShutdownHook).toHaveBeenCalledTimes(1);
  await lifecycle.addBeforeShutdownHook.mock.calls[0][0]();
  expect((await stopping).ready).toBe(false);
  expect(check.mock.calls[3][0].aborted).toBe(true);
  expect((await readiness.snapshot()).ready).toBe(false);
});

it('lets an explicit empty configured policy override host requirements', async () => {
  const lifecycle = mockServices.rootLifecycle.mock();
  const tester = ServiceFactoryTester.from(
    createPortalReadinessServiceFactory({ defaultRequiredChecks: ['aap'] }),
    {
      dependencies: [
        lifecycle.factory,
        mockServices.rootConfig.factory({
          data: {
            portal: { health: { readiness: { requiredChecks: [] } } },
          },
        }),
      ],
    },
  );
  const readiness = await tester.getSubject();
  await lifecycle.addStartupHook.mock.calls[0][0]();
  expect(await readiness.snapshot()).toEqual({ ready: true, checks: {} });
});

it('uses a generic empty policy when the host factory has no defaults', async () => {
  const lifecycle = mockServices.rootLifecycle.mock();
  const tester = ServiceFactoryTester.from(
    createPortalReadinessServiceFactory(),
    {
      dependencies: [lifecycle.factory],
    },
  );
  const readiness = await tester.getSubject();
  await lifecycle.addStartupHook.mock.calls[0][0]();
  expect(await readiness.snapshot()).toEqual({ ready: true, checks: {} });
});

it('provides the default readiness service to root consumers without a host override', async () => {
  const lifecycle = mockServices.rootLifecycle.mock();
  const consumer = createServiceFactory({
    service: createServiceRef<PortalReadiness>({
      id: 'test.readiness-consumer',
      scope: 'root',
    }),
    deps: { readiness: portalReadinessServiceRef },
    factory: ({ readiness }) => readiness,
  });
  const tester = ServiceFactoryTester.from(consumer, {
    dependencies: [lifecycle.factory],
  });
  const readiness = await tester.getSubject();
  await lifecycle.addStartupHook.mock.calls[0][0]();
  expect(await readiness.snapshot()).toEqual({ ready: true, checks: {} });
  expect(await tester.getService(portalReadinessServiceRef)).toBe(readiness);
});
