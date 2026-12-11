import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ConfigReader } from '@backstage/config';
import {
  BackstageIdentityApi,
  ProfileInfoApi,
  configApiRef,
} from '@backstage/core-plugin-api';
import { renderInTestApp, TestApiProvider } from '@backstage/test-utils';
import { SignInPage } from './SignInPage';
import { rhAapAuthApiRef } from '../../apis';

type SignInAuthApi = BackstageIdentityApi & ProfileInfoApi;

describe('SignInPage', () => {
  const identity = {
    identity: {
      type: 'user' as const,
      userEntityRef: 'user:default/test-user',
      ownershipEntityRefs: ['user:default/test-user'],
    },
    token: 'test-token',
  };

  const createAuthApi = () =>
    ({
      getBackstageIdentity: jest.fn(),
      getProfile: jest.fn().mockResolvedValue({
        displayName: 'Test User',
      }),
    }) as unknown as jest.Mocked<SignInAuthApi>;

  const render = async (
    authApi: jest.Mocked<SignInAuthApi>,
    onSignInSuccess = jest.fn(),
    routeEntries?: string[],
  ) => {
    await renderInTestApp(
      <TestApiProvider
        apis={[
          [configApiRef, new ConfigReader({ app: { title: 'Test Portal' } })],
          [rhAapAuthApiRef, authApi],
        ]}
      >
        <SignInPage onSignInSuccess={onSignInSuccess} />
      </TestApiProvider>,
      { routeEntries },
    );

    return { onSignInSuccess };
  };

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('uses an existing session without starting another OAuth request', async () => {
    const authApi = createAuthApi();
    authApi.getBackstageIdentity.mockResolvedValue(identity);

    const { onSignInSuccess } = await render(authApi);

    await waitFor(() => expect(onSignInSuccess).toHaveBeenCalledTimes(1));
    expect(authApi.getBackstageIdentity).toHaveBeenCalledTimes(1);
    expect(authApi.getBackstageIdentity).toHaveBeenCalledWith({
      optional: true,
    });
    expect(screen.queryByText(/Login failed/i)).not.toBeInTheDocument();
  });

  it('shows an actionable message without exposing nonce details', async () => {
    const authApi = createAuthApi();
    const error = new Error('Auth response is missing cookie nonce');
    error.name = 'ProviderError token=secret session=internal.example.com';
    const consoleError = jest.spyOn(console, 'error').mockImplementation();
    authApi.getBackstageIdentity
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(error);

    try {
      const { onSignInSuccess } = await render(authApi);

      expect(
        await screen.findByText(
          'We could not sign you in with Ansible Automation Platform. Please try again.',
        ),
      ).toBeInTheDocument();
      expect(screen.queryByText(/cookie nonce/i)).not.toBeInTheDocument();
      expect(screen.queryByText(/rhaap-nonce/i)).not.toBeInTheDocument();
      expect(screen.queryByText(/caused by.*Error/i)).not.toBeInTheDocument();
      expect(onSignInSuccess).not.toHaveBeenCalled();
      expect(authApi.getBackstageIdentity).toHaveBeenNthCalledWith(1, {
        optional: true,
      });
      expect(authApi.getBackstageIdentity).toHaveBeenNthCalledWith(2, {
        instantPopup: true,
      });
      expect(
        screen.getByRole('button', { name: 'Sign In' }),
      ).toBeInTheDocument();
      await waitFor(() =>
        expect(consoleError).toHaveBeenCalledWith(
          'Ansible Automation Platform sign-in failed.',
          'UnknownError',
        ),
      );
      expect(consoleError).not.toHaveBeenCalledWith(expect.anything(), error);
      expect(screen.queryByText(/Login failed/i)).not.toBeInTheDocument();
    } finally {
      consoleError.mockRestore();
    }
  });

  it('allows retrying after an OAuth redirect error', async () => {
    const authApi = createAuthApi();
    const consoleError = jest.spyOn(console, 'error').mockImplementation();
    authApi.getBackstageIdentity
      .mockResolvedValueOnce(undefined)
      .mockResolvedValueOnce(identity);

    try {
      const { onSignInSuccess } = await render(authApi, jest.fn(), [
        '/?error=access_denied&error_description=Login%20denied',
      ]);

      expect(
        await screen.findByText(
          'We could not sign you in with Ansible Automation Platform. Please try again.',
        ),
      ).toBeInTheDocument();
      expect(screen.queryByText('access_denied')).not.toBeInTheDocument();
      expect(authApi.getBackstageIdentity).toHaveBeenCalledTimes(1);
      await waitFor(() =>
        expect(consoleError).toHaveBeenCalledWith(
          'Ansible Automation Platform sign-in failed.',
          'Error',
        ),
      );

      await userEvent.click(screen.getByRole('button', { name: 'Sign In' }));

      await waitFor(() => expect(onSignInSuccess).toHaveBeenCalledTimes(1));
      expect(authApi.getBackstageIdentity).toHaveBeenNthCalledWith(2, {
        instantPopup: true,
      });
      expect(consoleError).toHaveBeenCalledTimes(1);
    } finally {
      consoleError.mockRestore();
    }
  });
});
