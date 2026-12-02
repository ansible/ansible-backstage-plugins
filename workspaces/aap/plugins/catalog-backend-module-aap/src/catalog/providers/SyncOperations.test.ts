/** @jest-environment node */
import { SyncOperations } from './SyncOperations';

it('does not attribute a previous scheduled completion to a queued manual request', () => {
  const operations = new SyncOperations();
  operations.started();
  operations.completed('success');
  operations.reserve('manual-request');
  expect(operations.snapshot()['manual-request']).toEqual({ state: 'pending' });
  operations.started();
  const executionId = operations.snapshot()['manual-request'].executionId;
  expect(executionId).toEqual(expect.any(String));
  operations.completed('failure');
  expect(operations.snapshot()['manual-request']).toEqual({
    state: 'failure',
    executionId,
  });
});

it('joins an active execution and retains its result after later executions', () => {
  const operations = new SyncOperations();
  operations.started();
  expect(operations.reserve('joined-request')).toEqual({
    existing: false,
    running: true,
  });
  operations.completed('success');
  const result = operations.snapshot()['joined-request'];
  operations.started();
  operations.completed('failure');
  expect(operations.snapshot()['joined-request']).toEqual(result);
  expect(result.state).toBe('success');
  expect(operations.reserve('joined-request').existing).toBe(true);
});

it('does not discard an execution claimed during a failed trigger', () => {
  const operations = new SyncOperations();
  operations.reserve('claimed-request');
  operations.started();
  operations.reject('claimed-request');
  operations.completed('failure');
  expect(operations.snapshot()['claimed-request'].state).toBe('failure');
  operations.reserve('rejected-request');
  operations.reject('rejected-request');
  expect(operations.snapshot()['rejected-request']).toBeUndefined();
});

it('bounds retained receipts and expires them without treating them as complete', () => {
  jest.useFakeTimers();
  try {
    const operations = new SyncOperations();
    for (let i = 0; i < 100; i++) operations.reserve(`request-${i}`);
    expect(() => operations.reserve('overflow')).toThrow(
      'Too many tracked sync requests',
    );
    jest.advanceTimersByTime(60 * 60 * 1000 + 1);
    expect(operations.snapshot()).toEqual({});
    expect(operations.reserve('new-request').existing).toBe(false);
  } finally {
    jest.useRealTimers();
  }
});
