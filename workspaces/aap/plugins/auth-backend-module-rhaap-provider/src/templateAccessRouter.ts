import { createHash } from 'node:crypto';
import { setTimeout } from 'node:timers/promises';
import type {
  AuthService,
  BackstageCredentials,
  BackstageUserPrincipal,
  HttpAuthService,
  LoggerService,
} from '@backstage/backend-plugin-api';
import { stringifyEntityRef } from '@backstage/catalog-model';
import type { Config } from '@backstage/config';
import { AuthenticationError } from '@backstage/errors';
import type { IAAPService } from '@ansible/aap-node';
import Router from 'express-promise-router';
import { catalogUserName } from './resolvers';
import type { TemplateAccessStore } from './templateAccessStore';

const TEMPLATE_ACCESS_PATH = '/rhaap/user-job-template-access';
const LOOKUP_TIMEOUT_MS = 7_000;

export function createTemplateAccessRouter({
  ansibleService,
  auth,
  httpAuth,
  store,
  config,
  logger,
}: {
  ansibleService: Pick<
    IAAPService,
    'fetchProfile' | 'getVisibleJobTemplateIds'
  >;
  auth: AuthService;
  httpAuth: HttpAuthService;
  store: TemplateAccessStore;
  config: Config;
  logger: LoggerService;
}) {
  const router = Router();

  async function getAccessKey(
    credentials: BackstageCredentials<BackstageUserPrincipal>,
  ) {
    // The same limited user token is available for the browser request and
    // the later Catalog request made on its behalf. Store only a digest of it.
    const { token } = await auth.getLimitedUserToken(credentials);
    const digest = createHash('sha256').update(token).digest('base64url');
    return `controller-templates:${digest}`;
  }

  async function lookupTemplateIds(
    token: string,
    userRef: string,
    signal: AbortSignal,
  ): Promise<number[]> {
    const profile = await ansibleService.fetchProfile(token);
    if (
      !profile.username ||
      stringifyEntityRef({
        kind: 'User',
        name: catalogUserName(profile.username, Number(profile.id), config),
      }) !== userRef
    ) {
      throw new AuthenticationError(
        'AAP session does not match the signed-in user',
      );
    }
    signal.throwIfAborted();

    return ansibleService.getVisibleJobTemplateIds(token);
  }

  router.post(TEMPLATE_ACCESS_PATH, async (req, res) => {
    res.set('Cache-Control', 'no-store');
    const credentials = await httpAuth.credentials(req as any, {
      allow: ['user'],
    });
    const key = await getAccessKey(credentials);
    const token = req.get('x-rhaap-access-token');

    const attempt = await store.begin(key);
    if (!token) {
      await store.complete(key, attempt, []);
      res.status(204).end();
      return;
    }
    const timeout = new AbortController();
    try {
      const ids = await Promise.race([
        lookupTemplateIds(
          token,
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
      res.status(204).end();
    } catch (error) {
      await store.complete(key, attempt, []);
      if (error instanceof AuthenticationError) throw error;
      logger.warn('Unable to refresh the user’s Controller template access');
      res
        .status(502)
        .json({ error: 'Unable to refresh Controller template access' });
    } finally {
      timeout.abort();
    }
  });

  router.get(TEMPLATE_ACCESS_PATH, async (req, res) => {
    res.set('Cache-Control', 'no-store');
    const credentials = await httpAuth.credentials(req as any, {
      allow: ['user'],
    });
    const key = await getAccessKey(credentials);
    res.json({ ids: await store.read(key) });
  });

  return router;
}
