import { createHash } from 'node:crypto';
import { setTimeout } from 'node:timers/promises';
import {
  coreServices,
  createServiceFactory,
  type AuthService,
  type BackstageCredentials,
  type BackstageUserPrincipal,
  type LoggerService,
} from '@backstage/backend-plugin-api';
import { stringifyEntityRef } from '@backstage/catalog-model';
import type { Config } from '@backstage/config';
import { AuthenticationError } from '@backstage/errors';
import {
  aapTemplateAccessServiceRef,
  resolveAapCatalogUserName,
  type AapTemplateAccessService,
  type IAAPService,
  ansibleServiceRef,
} from '@ansible/aap-node';
import {
  createTemplateAccessStore,
  type TemplateAccessStore,
} from './templateAccessStore';

const LOOKUP_TIMEOUT_MS = 7_000;

export function createTemplateAccessService({
  ansibleService,
  auth,
  store,
  config,
  logger,
}: {
  ansibleService: Pick<
    IAAPService,
    'fetchProfile' | 'getVisibleJobTemplateIds'
  >;
  auth: Pick<AuthService, 'getLimitedUserToken'>;
  store: TemplateAccessStore;
  config: Config;
  logger: LoggerService;
}): AapTemplateAccessService {
  async function getAccessKey(
    credentials: BackstageCredentials<BackstageUserPrincipal>,
  ) {
    // Browser requests and Catalog's on-behalf-of requests share a limited
    // user token. Persist its digest so different sessions stay isolated.
    const { token } = await auth.getLimitedUserToken(credentials);
    const digest = createHash('sha256').update(token).digest('base64url');
    return `controller-templates:${digest}`;
  }

  async function lookupTemplateIds(
    token: string,
    userRef: string,
    signal: AbortSignal,
  ) {
    const profile = await ansibleService.fetchProfile(token);
    if (
      !profile.username ||
      stringifyEntityRef({
        kind: 'User',
        name: resolveAapCatalogUserName(
          profile.username,
          Number(profile.id),
          config,
        ),
      }) !== userRef
    ) {
      throw new AuthenticationError(
        'AAP session does not match the signed-in user',
      );
    }
    signal.throwIfAborted();

    return ansibleService.getVisibleJobTemplateIds(token);
  }

  return {
    async refresh(credentials, controllerToken) {
      const key = await getAccessKey(credentials);
      const attempt = await store.begin(key);
      if (!controllerToken) {
        await store.complete(key, attempt, []);
        return 'ok';
      }

      const timeout = new AbortController();
      try {
        const ids = await Promise.race([
          lookupTemplateIds(
            controllerToken,
            credentials.principal.userEntityRef,
            timeout.signal,
          ),
          setTimeout(LOOKUP_TIMEOUT_MS, undefined, {
            signal: timeout.signal,
          }).then(() => {
            throw new Error('Controller template access lookup timed out');
          }),
        ]);
        await store.complete(key, attempt, ids);
        return 'ok';
      } catch (error) {
        await store.complete(key, attempt, []);
        if (error instanceof AuthenticationError) throw error;
        logger.warn('Unable to refresh the user’s Controller template access');
        return 'unavailable';
      } finally {
        timeout.abort();
      }
    },
    async read(credentials) {
      return store.read(await getAccessKey(credentials));
    },
  };
}

// The AAP plugin consumes this factory using its own database and scheduler.
export const templateAccessServiceFactory = createServiceFactory({
  service: aapTemplateAccessServiceRef,
  deps: {
    ansibleService: ansibleServiceRef,
    auth: coreServices.auth,
    config: coreServices.rootConfig,
    database: coreServices.database,
    logger: coreServices.logger,
    scheduler: coreServices.scheduler,
  },
  async factory({ database, scheduler, ...deps }) {
    const store = await createTemplateAccessStore(await database.getClient());
    await scheduler.scheduleTask({
      id: 'aap-template-access-cleanup',
      frequency: { minutes: 5 },
      timeout: { seconds: 30 },
      fn: store.deleteExpired,
    });
    return createTemplateAccessService({ ...deps, store });
  },
});
