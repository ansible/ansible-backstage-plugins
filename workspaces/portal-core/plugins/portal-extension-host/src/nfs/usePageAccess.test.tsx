import { act, renderHook, waitFor } from '@testing-library/react';
import { useApiHolder } from '@backstage/frontend-plugin-api';
import {
  portalContributionsApiRef,
  type PageAccessDescriptor,
} from '@ansible/portal-extension-api/alpha';
import { usePageAccess } from './usePageAccess';

jest.mock('@backstage/frontend-plugin-api', () => ({
  ...jest.requireActual('@backstage/frontend-plugin-api'),
  useApiHolder: jest.fn(),
}));
const check = jest.fn();
const rule: PageAccessDescriptor = {
  id: 'page-access:example/main',
  ownerPlugin: 'example',
  page: 'page:example',
  authorization: { type: 'custom', check },
};
// The API holder and contribution provider must remain stable between renders.
function stableHolder(rules = [rule]) {
  const provider = { pageAccess: rules };
  return {
    get: (ref: { id: string }) =>
      ref.id === portalContributionsApiRef.id ? (provider as never) : undefined,
  };
}
beforeEach(() => {
  check.mockReset().mockResolvedValue(true);
  jest.mocked(useApiHolder).mockReturnValue(stableHolder());
});
it('hides guarded links while loading and preserves unrestricted pages', async () => {
  let resolve!: (value: boolean) => void;
  check.mockReturnValue(
    new Promise<boolean>(done => {
      resolve = done;
    }),
  );
  const { result } = renderHook(() =>
    usePageAccess(['page:example', 'page:public']),
  );
  expect([...result.current.allowed]).toEqual(['page:public']);
  expect(result.current.loading).toBe(true);
  await act(async () => resolve(true));
  await waitFor(() => expect(result.current.loading).toBe(false));
  expect(result.current.allowed.has('page:example')).toBe(true);
});
it.each(['deny', 'error', 'invalid'] as const)(
  'fails closed for %s',
  async mode => {
    if (mode === 'deny') check.mockResolvedValue(false);
    if (mode === 'error') check.mockRejectedValue(new Error('offline'));
    if (mode === 'invalid')
      jest.mocked(useApiHolder).mockReturnValue(stableHolder([rule, rule]));
    const { result } = renderHook(() => usePageAccess(['page:example']));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.allowed.size).toBe(0);
  },
);
it('ignores an old identity/API holder result after the host changes', async () => {
  let resolve!: (value: boolean) => void;
  check.mockReturnValueOnce(
    new Promise<boolean>(done => {
      resolve = done;
    }),
  );
  const { result, rerender } = renderHook(() =>
    usePageAccess(['page:example']),
  );
  check.mockResolvedValue(false);
  jest.mocked(useApiHolder).mockReturnValue(stableHolder());
  rerender();
  await waitFor(() => expect(result.current.loading).toBe(false));
  await act(async () => resolve(true));
  expect(result.current.allowed.has('page:example')).toBe(false);
});
it('refreshes permissions when the window regains focus', async () => {
  const { result } = renderHook(() => usePageAccess(['page:example']));
  await waitFor(() =>
    expect(result.current.allowed.has('page:example')).toBe(true),
  );
  check.mockResolvedValue(false);
  void act(() => window.dispatchEvent(new Event('focus')));
  await waitFor(() => expect(result.current.loading).toBe(false));
  expect(result.current.allowed.size).toBe(0);
});

it('bounds a stalled owner check and keeps that page hidden', async () => {
  jest.useFakeTimers();
  try {
    check.mockReturnValue(new Promise(() => {}));
    const { result, unmount } = renderHook(() =>
      usePageAccess(['page:example']),
    );
    await act(async () => {
      jest.advanceTimersByTime(10000);
    });
    expect(result.current.loading).toBe(false);
    expect(result.current.error).toBeInstanceOf(Error);
    expect(result.current.allowed.size).toBe(0);
    unmount();
  } finally {
    jest.useRealTimers();
  }
});

it('publishes an allowed page without waiting for another guarded page', async () => {
  const stalled = {
    ...rule,
    id: 'page-access:example/stalled',
    page: 'page:stalled',
    authorization: {
      type: 'custom' as const,
      check: () => new Promise<boolean>(() => {}),
    },
  };
  jest.mocked(useApiHolder).mockReturnValue(stableHolder([rule, stalled]));
  const { result, unmount } = renderHook(() =>
    usePageAccess(['page:example', 'page:stalled']),
  );
  await waitFor(() =>
    expect(result.current.allowed.has('page:example')).toBe(true),
  );
  expect(result.current.pending.has('page:example')).toBe(false);
  expect(result.current.pending.has('page:stalled')).toBe(true);
  expect(result.current.allowed.has('page:stalled')).toBe(false);
  unmount();
});

it('keeps public pages available when no contribution provider is installed', async () => {
  jest.mocked(useApiHolder).mockReturnValue({ get: () => undefined });
  const { result } = renderHook(() => usePageAccess(['page:public']));
  await waitFor(() => expect(result.current.loading).toBe(false));
  expect([...result.current.allowed]).toEqual(['page:public']);
  expect(result.current.pending.size).toBe(0);
  expect(check).not.toHaveBeenCalled();
});
it('ignores a stale page-set result after the requested pages change', async () => {
  let resolve!: (allowed: boolean) => void;
  check.mockReturnValue(
    new Promise<boolean>(done => {
      resolve = done;
    }),
  );
  const { result, rerender } = renderHook(({ ids }) => usePageAccess(ids), {
    initialProps: { ids: ['page:example'] },
  });
  rerender({ ids: ['page:public'] });
  await waitFor(() => expect(result.current.loading).toBe(false));
  await act(async () => resolve(true));
  expect([...result.current.allowed]).toEqual(['page:public']);
});

it('isolates invalid policies while still discovering unrelated pages', async () => {
  jest
    .mocked(useApiHolder)
    .mockReturnValue(
      stableHolder([rule, rule, { ...rule, page: 'page:healthy' }]),
    );
  const { result } = renderHook(() =>
    usePageAccess(['page:example', 'page:healthy', 'page:public']),
  );
  await waitFor(() => expect(result.current.loading).toBe(false));
  expect([...result.current.allowed].sort()).toEqual([
    'page:healthy',
    'page:public',
  ]);
  expect(result.current.error).toBeInstanceOf(Error);
});

it('fails all discovery closed when a malformed declaration has no usable target', async () => {
  jest
    .mocked(useApiHolder)
    .mockReturnValue(stableHolder([{ ...rule, page: 'invalid' }]));
  const { result } = renderHook(() =>
    usePageAccess(['page:example', 'page:public']),
  );
  await waitFor(() => expect(result.current.loading).toBe(false));
  expect(result.current.allowed.size).toBe(0);
  expect(result.current.error).toBeInstanceOf(Error);
  expect(check).not.toHaveBeenCalled();
});
