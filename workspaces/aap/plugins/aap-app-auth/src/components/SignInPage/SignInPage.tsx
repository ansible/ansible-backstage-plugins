import { SignInPageProps } from '@backstage/core-plugin-api';
import { SignInPage as CoreSignInPage } from '@backstage/core-components';
import Typography from '@mui/material/Typography';
import { useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { rhAapAuthApiRef } from '../../api';

function RetryableSignInError({ error }: Readonly<{ error?: Error }>) {
  const [searchParams, setSearchParams] = useSearchParams();

  useEffect(() => {
    if (!searchParams.has('error')) {
      return;
    }

    const nextSearchParams = new URLSearchParams(searchParams);
    nextSearchParams.delete('error');
    nextSearchParams.delete('error_description');
    setSearchParams(nextSearchParams, { replace: true });
  }, [searchParams, setSearchParams]);

  return (
    <Typography variant="body1" color="error">
      {error?.message}
    </Typography>
  );
}

export function SignInPage(props: SignInPageProps): React.JSX.Element {
  return (
    <CoreSignInPage
      {...props}
      auto
      ErrorComponent={RetryableSignInError}
      provider={{
        id: 'rhaap',
        title: 'Ansible Automation Platform',
        message: 'Sign in using Ansible Automation Platform',
        apiRef: rhAapAuthApiRef,
      }}
    />
  );
}
