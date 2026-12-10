import { useMemo } from 'react';
import { ConfigReader } from '@backstage/config';
import { GithubAuth, GitlabAuth } from '@backstage/core-app-api';
import {
  configApiRef,
  discoveryApiRef,
  oauthRequestApiRef,
  useApi,
} from '@backstage/frontend-plugin-api';
import {
  ScmAuth,
  scmAuthApiRef,
  type ScmAuthApi,
} from '@backstage/integration-react';

export function createEePublishingAuth({
  configApi,
  discoveryApi,
  oauthRequestApi,
  hostScmAuth,
}: {
  configApi: typeof configApiRef.T;
  discoveryApi: typeof discoveryApiRef.T;
  oauthRequestApi: typeof oauthRequestApiRef.T;
  hostScmAuth: ScmAuthApi;
}): ScmAuthApi {
  if (
    !configApi.getOptionalBoolean('ansible.ee.usePopupOAuth') ||
    !configApi.getOptionalBoolean('enableExperimentalRedirectFlow')
  ) {
    return hostScmAuth;
  }

  const popupConfig = new ConfigReader({
    enableExperimentalRedirectFlow: false,
  });
  const environment = configApi.getOptionalString('auth.environment');

  return {
    getCredentials(request) {
      // The built-in popup clients can only authenticate their public providers.
      const { origin } = new URL(request.url);
      const isGitHub = origin === 'https://github.com';
      if (!isGitHub && origin !== 'https://gitlab.com') {
        return hostScmAuth.getCredentials(request);
      }

      const title = isGitHub ? 'GitHub' : 'GitLab';
      const options = {
        configApi: popupConfig,
        discoveryApi,
        oauthRequestApi,
        environment,
        provider: {
          id: isGitHub ? 'github' : 'gitlab',
          title,
          icon: () => null,
          message: `Sign in to ${title} in a popup to publish this execution environment.`,
        },
      };
      // Each attempt refreshes against the provider cookie so a host Settings
      // disconnect cannot leave a cached publishing session in a later wizard.
      const auth = isGitHub
        ? ScmAuth.forGithub(GithubAuth.create(options))
        : ScmAuth.forGitlab(GitlabAuth.create(options));
      return auth.getCredentials(request);
    },
  };
}

export async function loadNativeScmSelector() {
  const { getEEAuthoringField, ScmSelectorAuthProvider } = await import(
    '@ansible/portal-scaffolder-react'
  );
  const field = getEEAuthoringField('ScmSelector');
  const Field = field.component;

  function NativeScmSelector(
    props: Readonly<React.ComponentProps<typeof Field>>,
  ) {
    const configApi = useApi(configApiRef);
    const discoveryApi = useApi(discoveryApiRef);
    const oauthRequestApi = useApi(oauthRequestApiRef);
    const hostScmAuth = useApi(scmAuthApiRef);
    const auth = useMemo(
      () =>
        createEePublishingAuth({
          configApi,
          discoveryApi,
          oauthRequestApi,
          hostScmAuth,
        }),
      [configApi, discoveryApi, oauthRequestApi, hostScmAuth],
    );
    return (
      <ScmSelectorAuthProvider value={auth}>
        <Field {...props} />
      </ScmSelectorAuthProvider>
    );
  }

  return { ...field, component: NativeScmSelector };
}
