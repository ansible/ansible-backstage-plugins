import { SignInPageProps } from '@backstage/core-plugin-api';
import { SignInPage as CoreSignInPage } from '@backstage/core-components';
import Alert from '@material-ui/lab/Alert';
import { useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { rhAapAuthApiRef } from '../../apis';

const SIGN_IN_ERROR_MESSAGE =
  'We could not sign you in with Ansible Automation Platform. Please try again.';
const SAFE_SIGN_IN_ERROR_NAMES = new Set([
  'AuthenticationError',
  'Error',
  'NotAllowedError',
  'PopupClosedError',
  'PopupRejectedError',
  'ResponseError',
]);

function safeSignInErrorName(error: Error): string {
  return SAFE_SIGN_IN_ERROR_NAMES.has(error.name) ? error.name : 'UnknownError';
}

function AapSignInError({
  error,
}: Readonly<{ error?: Error }>): React.JSX.Element {
  const [searchParams, setSearchParams] = useSearchParams();

  useEffect(() => {
    if (error) {
      // eslint-disable-next-line no-console
      console.error(
        'Ansible Automation Platform sign-in failed.',
        safeSignInErrorName(error),
      );
    }
  }, [error]);

  useEffect(() => {
    if (!searchParams.has('error')) {
      return;
    }

    const nextSearchParams = new URLSearchParams(searchParams);
    nextSearchParams.delete('error');
    nextSearchParams.delete('error_description');
    setSearchParams(nextSearchParams, { replace: true });
  }, [searchParams, setSearchParams]);

  return <Alert severity="error">{SIGN_IN_ERROR_MESSAGE}</Alert>;
}

export function SignInPage(props: SignInPageProps): React.JSX.Element {
  return (
    <CoreSignInPage
      {...props}
      auto
      ErrorComponent={AapSignInError}
      provider={{
        id: 'rhaap',
        title: 'Ansible Automation Platform',
        message: 'Sign in using Ansible Automation Platform',
        apiRef: rhAapAuthApiRef,
      }}
    />
  );
}
