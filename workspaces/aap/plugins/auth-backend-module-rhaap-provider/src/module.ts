import {
  createBackendModule,
  coreServices,
} from '@backstage/backend-plugin-api';
import {
  authProvidersExtensionPoint,
  createOAuthProviderFactory,
} from '@backstage/plugin-auth-node';
import { ansibleServiceRef, userProvisionerRef } from '@ansible/aap-node';
import { AAPAuthSignInResolvers } from './resolvers';
import { aapAuthAuthenticator } from './authenticator';
import { createUserJobTemplatesRouter } from './userJobTemplatesRouter';

export const authModuleRhaapProvider = createBackendModule({
  pluginId: 'auth',
  moduleId: 'rhaap-provider',
  /** Declare dependencies for the AAP OAuth provider and authenticated user-job-template routes. */
  register(reg) {
    reg.registerInit({
      deps: {
        providers: authProvidersExtensionPoint,
        ansibleService: ansibleServiceRef,
        userProvisioner: userProvisionerRef,
        config: coreServices.rootConfig,
        httpRouter: coreServices.httpRouter,
        httpAuth: coreServices.httpAuth,
        logger: coreServices.logger,
      },
      /** Register the AAP OAuth provider, sign-in resolvers and user-job-template router. */
      init({
        providers,
        ansibleService,
        userProvisioner,
        config,
        httpRouter,
        httpAuth,
        logger,
      }) {
        return Promise.resolve().then(() => {
          providers.registerProvider({
            providerId: 'rhaap',
            factory: createOAuthProviderFactory({
              authenticator: aapAuthAuthenticator(ansibleService),
              signInResolverFactories: {
                usernameMatchingUser:
                  AAPAuthSignInResolvers.createUsernameMatchingUser(config),
                allowNewAAPUserSignIn:
                  AAPAuthSignInResolvers.allowNewAAPUserSignIn({
                    userProvisioner,
                    config,
                  }),
              },
            }),
          });

          const authBaseUrl = config.getString('backend.baseUrl');
          const userJobTemplatesRouter = createUserJobTemplatesRouter({
            logger,
            config,
            httpAuth,
            ansibleService,
            authBaseUrl,
          });

          httpRouter.use(userJobTemplatesRouter as any);
          // Backstage's auth plugin owns its protocol exceptions. This custom
          // API enforces its own user principal in createUserJobTemplatesRouter.
        });
      },
    });
  },
});
