import { PortalReadiness } from './readiness';

afterEach(() => jest.useRealTimers());

it('fails before startup, for missing required checks, and during shutdown', async () => {
  const readiness = new PortalReadiness({ requiredChecks: ['dependency'] });
  expect((await readiness.snapshot()).ready).toBe(false);
  readiness.markStarted();
  expect(await readiness.snapshot()).toEqual({
    ready: false,
    checks: { dependency: 'unregistered' },
  });
  readiness.register({ id: 'dependency', check: async () => {} });
  expect((await readiness.snapshot()).ready).toBe(true);
  readiness.markStopping();
  expect((await readiness.snapshot()).ready).toBe(false);
});

it('does not probe optional dependencies unless diagnostics request them', async () => {
  const readiness = new PortalReadiness({ requiredChecks: [] });
  const check = jest.fn().mockRejectedValue(new Error('Unavailable'));
  readiness.register({ id: 'optional', check });
  readiness.markStarted();
  expect(await readiness.snapshot()).toEqual({ ready: true, checks: {} });
  expect(check).not.toHaveBeenCalled();
  expect(await readiness.snapshot({ includeOptional: true })).toEqual({
    ready: true,
    checks: { optional: 'unavailable' },
  });
});

it('shares concurrent probes, caches results briefly, and replaces expired success with failure', async () => {
  jest.useFakeTimers();
  const readiness = new PortalReadiness({
    requiredChecks: ['dependency'],
    cacheTtlMs: 50,
  });
  let finish!: () => void;
  const check = jest
    .fn()
    .mockImplementationOnce(
      () =>
        new Promise<void>(resolve => {
          finish = resolve;
        }),
    )
    .mockRejectedValue(new Error('Unavailable'));
  readiness.register({ id: 'dependency', check });
  readiness.markStarted();
  const first = readiness.snapshot();
  const second = readiness.snapshot();
  await Promise.resolve();
  expect(check).toHaveBeenCalledTimes(1);
  finish();
  expect((await first).ready).toBe(true);
  expect((await second).ready).toBe(true);
  expect((await readiness.snapshot()).ready).toBe(true);
  await jest.advanceTimersByTimeAsync(50);
  expect((await readiness.snapshot()).ready).toBe(false);
  expect(check).toHaveBeenCalledTimes(2);
  expect((await readiness.snapshot()).ready).toBe(false);
  expect(check).toHaveBeenCalledTimes(2);
});

it('bounds even an uncooperative probe and aborts its signal', async () => {
  jest.useFakeTimers();
  const readiness = new PortalReadiness({
    requiredChecks: ['dependency'],
    timeoutMs: 30,
  });
  let signal!: AbortSignal;
  readiness.register({
    id: 'dependency',
    check: value => {
      signal = value;
      return new Promise(() => {});
    },
  });
  readiness.markStarted();
  const pending = readiness.snapshot();
  await jest.advanceTimersByTimeAsync(30);
  expect(await pending).toEqual({
    ready: false,
    checks: { dependency: 'unavailable' },
  });
  expect(signal.aborted).toBe(true);
});

it('cancels probes during shutdown and never returns stale success', async () => {
  const readiness = new PortalReadiness({ requiredChecks: ['dependency'] });
  let signal!: AbortSignal;
  readiness.register({
    id: 'dependency',
    check: value => {
      signal = value;
      return new Promise(() => {});
    },
  });
  readiness.markStarted();
  const pending = readiness.snapshot();
  await Promise.resolve();
  readiness.markStopping();
  expect(signal.aborted).toBe(true);
  expect((await pending).ready).toBe(false);
});

it('does not let an unregistered check complete as ready after replacement', async () => {
  const readiness = new PortalReadiness({ requiredChecks: ['dependency'] });
  const unregister = readiness.register({
    id: 'dependency',
    check: () => new Promise(() => {}),
  });
  readiness.markStarted();
  const pending = readiness.snapshot();
  await Promise.resolve();
  unregister();
  readiness.register({ id: 'dependency', check: async () => {} });
  expect((await pending).ready).toBe(false);
  expect((await readiness.snapshot()).ready).toBe(true);
  unregister();
  expect((await readiness.snapshot()).ready).toBe(true);
});

it('rejects a completed contributor replaced while another probe is pending', async () => {
  jest.useFakeTimers();
  const readiness = new PortalReadiness({
    requiredChecks: ['dependency', 'slow-dependency'],
    cacheTtlMs: 0,
  });
  const unregister = readiness.register({
    id: 'dependency',
    check: async () => {},
  });
  let finish!: () => void;
  const slowCheck = jest
    .fn()
    .mockImplementationOnce(
      () =>
        new Promise<void>(resolve => {
          finish = resolve;
        }),
    )
    .mockResolvedValue(undefined);
  readiness.register({ id: 'slow-dependency', check: slowCheck });
  readiness.markStarted();
  const pending = readiness.snapshot();
  await jest.advanceTimersByTimeAsync(0);

  unregister();
  const replacement = jest.fn().mockRejectedValue(new Error('Unavailable'));
  readiness.register({ id: 'dependency', check: replacement });
  finish();

  expect(await pending).toEqual({
    ready: false,
    checks: { dependency: 'unregistered', 'slow-dependency': 'ready' },
  });
  expect(replacement).not.toHaveBeenCalled();
  expect(await readiness.snapshot()).toEqual({
    ready: false,
    checks: { dependency: 'unavailable', 'slow-dependency': 'ready' },
  });
  expect(replacement).toHaveBeenCalledTimes(1);
});

it('isolates backend roots and rejects duplicate registration', async () => {
  const first = new PortalReadiness({ requiredChecks: ['dependency'] });
  const second = new PortalReadiness({ requiredChecks: ['dependency'] });
  first.register({ id: 'dependency', check: async () => {} });
  expect(() =>
    first.register({ id: 'dependency', check: async () => {} }),
  ).toThrow(/duplicate/);
  first.markStarted();
  second.markStarted();
  expect((await first.snapshot()).ready).toBe(true);
  expect((await second.snapshot()).ready).toBe(false);
});

it.each([
  { timeoutMs: 0 },
  { timeoutMs: -1 },
  { timeoutMs: Infinity },
  { timeoutMs: 2_147_483_648 },
  { cacheTtlMs: -1 },
  { cacheTtlMs: 0.5 },
])('rejects invalid probe timing %j', options => {
  expect(
    () => new PortalReadiness({ requiredChecks: [], ...options }),
  ).toThrow();
});

it.each(['Dependency', '1dependency', 'dependency/path'])(
  'rejects invalid required and registered check IDs: %s',
  id => {
    expect(() => new PortalReadiness({ requiredChecks: [id] })).toThrow(/IDs/);
    const readiness = new PortalReadiness({ requiredChecks: [] });
    expect(() => readiness.register({ id, check: jest.fn() })).toThrow(
      /Invalid/,
    );
  },
);
