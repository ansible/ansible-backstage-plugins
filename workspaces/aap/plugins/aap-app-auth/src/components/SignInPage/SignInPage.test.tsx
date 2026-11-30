import { screen, waitFor } from '@testing-library/react';
import { ConfigReader } from '@backstage/config';
import { configApiRef } from '@backstage/core-plugin-api';
import { renderInTestApp, TestApiProvider } from '@backstage/test-utils';
import { SignInPage } from './SignInPage';
import { AapAuthApiType, rhAapAuthApiRef } from '../../api';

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
    }) as unknown as jest.Mocked<AapAuthApiType>;

  const render = async (
    authApi: jest.Mocked<AapAuthApiType>,
    onSignInSuccess = jest.fn(),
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

  it('keeps a missing nonce failure on the sign-in page', async () => {
    const authApi = createAuthApi();
    authApi.getBackstageIdentity
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(
        new Error('Auth response is missing cookie nonce'),
      );

    const { onSignInSuccess } = await render(authApi);

    expect(
      await screen.findByText('Auth response is missing cookie nonce'),
    ).toBeInTheDocument();
    expect(onSignInSuccess).not.toHaveBeenCalled();
    expect(authApi.getBackstageIdentity).toHaveBeenNthCalledWith(1, {
      optional: true,
    });
    expect(authApi.getBackstageIdentity).toHaveBeenNthCalledWith(2, {
      instantPopup: true,
    });
    expect(screen.getByRole('button', { name: 'Sign In' })).toBeInTheDocument();
    expect(screen.queryByText(/Login failed/i)).not.toBeInTheDocument();
  });
});
