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
import { createTemplateAccessRouter } from './templateAccessRouter';
import { createTemplateAccessStore } from './templateAccessStore';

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
        auth: coreServices.auth,
        httpAuth: coreServices.httpAuth,
        database: coreServices.database,
        scheduler: coreServices.scheduler,
        logger: coreServices.logger,
      },
      /** Register the AAP OAuth provider, sign-in resolvers and user-job-template router. */
      init({
        providers,
        ansibleService,
        userProvisioner,
        config,
        httpRouter,
        auth,
        httpAuth,
        database,
        scheduler,
        logger,
      }) {
        return Promise.resolve().then(async () => {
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
          if (
            config.getOptionalBoolean('ansible.rhaap.enforceTemplateAccess')
          ) {
            const store = await createTemplateAccessStore(
              await database.getClient(),
            );
            await scheduler.scheduleTask({
              id: 'aap-template-access-cleanup',
              frequency: { minutes: 5 },
              timeout: { seconds: 30 },
              fn: store.deleteExpired,
            });
            httpRouter.use(
              createTemplateAccessRouter({
                ansibleService,
                auth,
                httpAuth,
                store,
                config,
                logger,
              }) as any,
            );
          }
          httpRouter.addAuthPolicy({
            path: '/rhaap/user-job-templates',
            allow: 'unauthenticated',
          });
        });
      },
    });
  },
});
