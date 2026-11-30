import { SignInPageProps } from '@backstage/core-plugin-api';
import { SignInPage as CoreSignInPage } from '@backstage/core-components';
import Alert from '@mui/material/Alert';
import { useEffect } from 'react';
import { rhAapAuthApiRef } from '../../api';

const SIGN_IN_ERROR_MESSAGE =
  'We could not sign you in with Ansible Automation Platform. Please try again.';

function AapSignInError({ error }: { error?: Error }): React.JSX.Element {
  useEffect(() => {
    if (error) {
      // eslint-disable-next-line no-console
      console.error('Ansible Automation Platform sign-in failed.', error);
    }
  }, [error]);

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
