import { act, render, screen, waitFor } from '@testing-library/react';
import { TestApiProvider } from '@backstage/test-utils';
import { identityApiRef } from '@backstage/core-plugin-api';
import { AuthenticationError } from '@backstage/errors';
import { ansibleApiRef } from '../../apis';
import { JobTemplatesProvider, useJobTemplates } from './JobTemplatesProvider';

const mockAnsibleApi = {
  getUserJobTemplates: jest.fn(),
};
const mockIdentityApi = { signOut: jest.fn().mockResolvedValue(undefined) };

function Probe() {
  const { jobTemplates, loadState, errorMessage } = useJobTemplates();
  return (
    <div>
      <span data-testid="load-state">{loadState}</span>
      <span data-testid="template-count">{jobTemplates.length}</span>
      <span data-testid="probe-error-message">{errorMessage}</span>
    </div>
  );
}

describe('JobTemplatesProvider', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockAnsibleApi.getUserJobTemplates.mockResolvedValue({
      items: [{ id: 1, name: 'Demo' }],
    });
  });

  it('signs out when the current Templates request detects an expired AAP session', async () => {
    mockAnsibleApi.getUserJobTemplates.mockRejectedValueOnce(
      new AuthenticationError('AAP session expired'),
    );

    render(
      <TestApiProvider
        apis={[
          [ansibleApiRef, mockAnsibleApi],
          [identityApiRef, mockIdentityApi],
        ]}
      >
        <JobTemplatesProvider>
          <Probe />
        </JobTemplatesProvider>
      </TestApiProvider>,
    );

    await waitFor(() =>
      expect(mockIdentityApi.signOut).toHaveBeenCalledTimes(1),
    );
    expect(screen.getByTestId('load-state')).toHaveTextContent('error');
  });

  it('does not sign out for a superseded session-expiry response', async () => {
    let rejectOldRequest: (error: Error) => void = () => {};
    mockAnsibleApi.getUserJobTemplates
      .mockResolvedValueOnce({ items: [{ id: 1, name: 'Demo' }] })
      .mockImplementationOnce(
        () =>
          new Promise((_, reject) => {
            rejectOldRequest = reject;
          }),
      )
      .mockResolvedValueOnce({ items: [{ id: 2, name: 'Current' }] });

    let refresh: ReturnType<typeof useJobTemplates>['refreshJobTemplates'];
    function Capture() {
      refresh = useJobTemplates().refreshJobTemplates;
      return <Probe />;
    }
    render(
      <TestApiProvider
        apis={[
          [ansibleApiRef, mockAnsibleApi],
          [identityApiRef, mockIdentityApi],
        ]}
      >
        <JobTemplatesProvider>
          <Capture />
        </JobTemplatesProvider>
      </TestApiProvider>,
    );
    await waitFor(() =>
      expect(screen.getByTestId('load-state')).toHaveTextContent('ready'),
    );

    await act(async () => {
      const old = refresh!({ background: true });
      await refresh!({ background: true });
      rejectOldRequest(new AuthenticationError('AAP session expired'));
      await old;
    });

    expect(mockIdentityApi.signOut).not.toHaveBeenCalled();
    expect(screen.getByTestId('template-count')).toHaveTextContent('1');
  });

  it('does not replace current templates with a superseded success', async () => {
    let resolveOldRequest: (value: {
      items: { id: number; name: string }[];
    }) => void = () => {};
    mockAnsibleApi.getUserJobTemplates
      .mockResolvedValueOnce({ items: [{ id: 1, name: 'Initial' }] })
      .mockImplementationOnce(
        () =>
          new Promise(resolve => {
            resolveOldRequest = resolve;
          }),
      )
      .mockResolvedValueOnce({
        items: [
          { id: 2, name: 'Current' },
          { id: 3, name: 'Also current' },
        ],
      });

    let refresh: ReturnType<typeof useJobTemplates>['refreshJobTemplates'];
    function Capture() {
      refresh = useJobTemplates().refreshJobTemplates;
      return <Probe />;
    }
    render(
      <TestApiProvider
        apis={[
          [ansibleApiRef, mockAnsibleApi],
          [identityApiRef, mockIdentityApi],
        ]}
      >
        <JobTemplatesProvider>
          <Capture />
        </JobTemplatesProvider>
      </TestApiProvider>,
    );
    await waitFor(() =>
      expect(screen.getByTestId('load-state')).toHaveTextContent('ready'),
    );

    await act(async () => {
      const old = refresh!({ background: true });
      await refresh!({ background: true });
      resolveOldRequest({ items: [{ id: 4, name: 'Outdated' }] });
      await old;
    });

    expect(screen.getByTestId('template-count')).toHaveTextContent('2');
    expect(mockIdentityApi.signOut).not.toHaveBeenCalled();
  });

  it('leaves a recoverable error when automatic sign-out fails', async () => {
    mockAnsibleApi.getUserJobTemplates.mockRejectedValueOnce(
      new AuthenticationError('AAP session expired'),
    );
    mockIdentityApi.signOut.mockRejectedValueOnce(new Error('sign-out failed'));

    render(
      <TestApiProvider
        apis={[
          [ansibleApiRef, mockAnsibleApi],
          [identityApiRef, mockIdentityApi],
        ]}
      >
        <JobTemplatesProvider>
          <Probe />
        </JobTemplatesProvider>
      </TestApiProvider>,
    );

    await waitFor(() =>
      expect(mockIdentityApi.signOut).toHaveBeenCalledTimes(1),
    );
    expect(screen.getByTestId('load-state')).toHaveTextContent('error');
    await waitFor(() =>
      expect(screen.getByTestId('probe-error-message')).toHaveTextContent(
        'Automatic sign-out failed; sign out manually.',
      ),
    );
  });

  it('keeps loaded job templates when the consumer remounts', async () => {
    const { rerender } = render(
      <TestApiProvider
        apis={[
          [ansibleApiRef, mockAnsibleApi],
          [identityApiRef, mockIdentityApi],
        ]}
      >
        <JobTemplatesProvider>
          <Probe />
        </JobTemplatesProvider>
      </TestApiProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('load-state')).toHaveTextContent('ready');
      expect(screen.getByTestId('template-count')).toHaveTextContent('1');
    });

    expect(mockAnsibleApi.getUserJobTemplates).toHaveBeenCalledTimes(1);

    rerender(
      <TestApiProvider
        apis={[
          [ansibleApiRef, mockAnsibleApi],
          [identityApiRef, mockIdentityApi],
        ]}
      >
        <JobTemplatesProvider>
          <div />
        </JobTemplatesProvider>
      </TestApiProvider>,
    );

    rerender(
      <TestApiProvider
        apis={[
          [ansibleApiRef, mockAnsibleApi],
          [identityApiRef, mockIdentityApi],
        ]}
      >
        <JobTemplatesProvider>
          <Probe />
        </JobTemplatesProvider>
      </TestApiProvider>,
    );

    expect(screen.getByTestId('load-state')).toHaveTextContent('ready');
    expect(screen.getByTestId('template-count')).toHaveTextContent('1');
    expect(mockAnsibleApi.getUserJobTemplates).toHaveBeenCalledTimes(1);
  });

  it('keeps ready state during background refresh', async () => {
    mockAnsibleApi.getUserJobTemplates
      .mockResolvedValueOnce({ items: [{ id: 1, name: 'Demo' }] })
      .mockResolvedValueOnce({
        items: [
          { id: 1, name: 'Demo' },
          { id: 2, name: 'New' },
        ],
      });

    const refreshRef: {
      current?: ReturnType<typeof useJobTemplates>['refreshJobTemplates'];
    } = { current: undefined };

    function RefreshCapture() {
      refreshRef.current = useJobTemplates().refreshJobTemplates;
      return <Probe />;
    }

    render(
      <TestApiProvider
        apis={[
          [ansibleApiRef, mockAnsibleApi],
          [identityApiRef, mockIdentityApi],
        ]}
      >
        <JobTemplatesProvider>
          <RefreshCapture />
        </JobTemplatesProvider>
      </TestApiProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('load-state')).toHaveTextContent('ready');
    });

    await refreshRef.current?.({ background: true });

    await waitFor(() => {
      expect(screen.getByTestId('template-count')).toHaveTextContent('2');
    });
    expect(screen.getByTestId('load-state')).toHaveTextContent('ready');
    expect(mockAnsibleApi.getUserJobTemplates).toHaveBeenCalledTimes(2);
  });

  it('sets error state when the initial fetch fails', async () => {
    mockAnsibleApi.getUserJobTemplates.mockRejectedValue(
      new Error('Controller unavailable'),
    );

    render(
      <TestApiProvider
        apis={[
          [ansibleApiRef, mockAnsibleApi],
          [identityApiRef, mockIdentityApi],
        ]}
      >
        <JobTemplatesProvider>
          <Probe />
        </JobTemplatesProvider>
      </TestApiProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('load-state')).toHaveTextContent('error');
    });
  });

  it('stringifies non-error rejections during the initial fetch', async () => {
    mockAnsibleApi.getUserJobTemplates.mockRejectedValue('plain failure');

    render(
      <TestApiProvider
        apis={[
          [ansibleApiRef, mockAnsibleApi],
          [identityApiRef, mockIdentityApi],
        ]}
      >
        <JobTemplatesProvider>
          <Probe />
        </JobTemplatesProvider>
      </TestApiProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('load-state')).toHaveTextContent('error');
    });
  });

  it('keeps ready state but records an error during background refresh', async () => {
    mockAnsibleApi.getUserJobTemplates
      .mockResolvedValueOnce({ items: [{ id: 1, name: 'Demo' }] })
      .mockRejectedValueOnce(new Error('background refresh failed'));

    const refreshRef: {
      current?: ReturnType<typeof useJobTemplates>['refreshJobTemplates'];
    } = { current: undefined };

    function RefreshCapture() {
      const { refreshJobTemplates, errorMessage } = useJobTemplates();
      refreshRef.current = refreshJobTemplates;
      return (
        <div>
          <Probe />
          <span data-testid="error-message">{errorMessage ?? ''}</span>
        </div>
      );
    }

    render(
      <TestApiProvider
        apis={[
          [ansibleApiRef, mockAnsibleApi],
          [identityApiRef, mockIdentityApi],
        ]}
      >
        <JobTemplatesProvider>
          <RefreshCapture />
        </JobTemplatesProvider>
      </TestApiProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('load-state')).toHaveTextContent('ready');
    });

    await refreshRef.current?.({ background: true });

    await waitFor(() => {
      expect(screen.getByTestId('error-message')).toHaveTextContent(
        'background refresh failed',
      );
    });
    expect(screen.getByTestId('load-state')).toHaveTextContent('ready');
  });
});
