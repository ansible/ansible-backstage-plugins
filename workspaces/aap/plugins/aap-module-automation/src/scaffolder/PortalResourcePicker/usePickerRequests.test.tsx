import { StrictMode } from 'react';
import { renderHook, act } from '@testing-library/react';
import { usePickerRequests } from './usePickerRequests';

function pending<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: Error) => void;
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}
test('new response wins; an obsolete response cannot reset loading or overwrite data', async () => {
  const { result } = renderHook(() => usePickerRequests<'options'>());
  const first = pending<string>();
  const second = pending<string>();
  const success = jest.fn();
  const failure = jest.fn();
  let a!: Promise<void>;
  let b!: Promise<void>;
  act(() => {
    a = result.current.run('options', () => first.promise, success, failure);
  });
  act(() => {
    b = result.current.run('options', () => second.promise, success, failure);
  });
  await act(async () => {
    first.resolve('old');
    await a;
  });
  expect(success).not.toHaveBeenCalled();
  expect(result.current.loading.options).toBe(true);
  await act(async () => {
    second.resolve('new');
    await b;
  });
  expect(success).toHaveBeenCalledWith('new');
  expect(result.current.loading.options).toBe(false);
});
test('reset invalidates a pending failure and clears loading', async () => {
  const { result } = renderHook(() => usePickerRequests<'options'>());
  const req = pending<string>();
  const failure = jest.fn();
  let work!: Promise<void>;
  act(() => {
    work = result.current.run('options', () => req.promise, jest.fn(), failure);
  });
  act(() => result.current.reset('options'));
  await act(async () => {
    req.reject(Error('secret response'));
    await work;
  });
  expect(failure).not.toHaveBeenCalled();
  expect(result.current.errors.options).toBeUndefined();
  expect(result.current.loading.options).toBe(false);
});
test('safe errors clear on retry; different lookup keys stay independent', async () => {
  const { result } = renderHook(() =>
    usePickerRequests<'sources' | 'versions'>(),
  );
  await act(async () => {
    await result.current.run(
      'sources',
      async () => {
        throw Error('private');
      },
      jest.fn(),
      () => 'Retry sources',
    );
  });
  expect(result.current.errors.sources).toBe('Retry sources');
  const req = pending<string>();
  let work!: Promise<void>;
  act(() => {
    work = result.current.run(
      'sources',
      () => req.promise,
      jest.fn(),
      () => 'Retry sources',
    );
  });
  expect(result.current.errors.sources).toBeUndefined();
  await act(async () => {
    await result.current.run(
      'versions',
      async () => [],
      jest.fn(),
      () => 'Retry versions',
    );
  });
  expect(result.current.loading.sources).toBe(true);
  await act(async () => {
    req.resolve('done');
    await work;
  });
});
test('unmount prevents success and error callbacks', async () => {
  const { result, unmount } = renderHook(() => usePickerRequests<'options'>());
  const req = pending<string>();
  const success = jest.fn();
  const failure = jest.fn();
  let work!: Promise<void>;
  act(() => {
    work = result.current.run('options', () => req.promise, success, failure);
  });
  unmount();
  await act(async () => {
    req.resolve('done');
    await work;
  });
  expect(success).not.toHaveBeenCalled();
  expect(failure).not.toHaveBeenCalled();
});
test('deferred loading retains the AAP token-before-spinner behavior', async () => {
  const { result } = renderHook(() => usePickerRequests<'options'>(), {
    wrapper: StrictMode,
  });
  const token = pending<string>();
  const data = pending<string>();
  let work!: Promise<void>;
  act(() => {
    work = result.current.run(
      'options',
      async (current, start) => {
        await token.promise;
        if (current()) start();
        return data.promise;
      },
      jest.fn(),
      jest.fn(),
      true,
    );
  });
  expect(result.current.loading.options).toBeUndefined();
  await act(async () => {
    token.resolve('token');
    await Promise.resolve();
  });
  expect(result.current.loading.options).toBe(true);
  await act(async () => {
    data.resolve('done');
    await work;
  });
  expect(result.current.loading.options).toBe(false);
});
