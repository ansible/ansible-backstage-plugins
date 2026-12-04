import { createHash, randomUUID } from 'node:crypto';
import { setTimeout } from 'node:timers/promises';
import type {
  AuthService,
  BackstageCredentials,
  BackstageUserPrincipal,
  CacheService,
  HttpAuthService,
  LoggerService,
} from '@backstage/backend-plugin-api';
import { stringifyEntityRef } from '@backstage/catalog-model';
import type { Config } from '@backstage/config';
import { AuthenticationError } from '@backstage/errors';
import { type IAAPService, isAapJobTemplateId } from '@ansible/aap-node';
import Router from 'express-promise-router';
import { catalogUserName } from './resolvers';

const TEMPLATE_ACCESS_PATH = '/rhaap/user-job-template-access';
const TEMPLATE_ACCESS_TTL_MS = 90_000;
const LOOKUP_TIMEOUT_MS = 7_000;

type RefreshAttempt = { id: string; previousId?: string };

export function createTemplateAccessRouter({
  ansibleService,
  auth,
  httpAuth,
  cache,
  config,
  logger,
}: {
  ansibleService: Pick<IAAPService, 'fetchProfile' | 'getResourceData'>;
  auth: AuthService;
  httpAuth: HttpAuthService;
  cache: CacheService;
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

    const { results } = await ansibleService.getResourceData(
      'job_templates',
      token,
    );
    if (!Array.isArray(results))
      throw new Error('Invalid Controller template list');
    return [
      ...new Set(
        results
          .map((item: { id?: unknown }) => item.id)
          .filter(isAapJobTemplateId),
      ),
    ];
  }

  function readAttempt(key: string, id: string) {
    return cache.get<number[]>(`${key}:${id}`);
  }

  router.post(TEMPLATE_ACCESS_PATH, async (req, res) => {
    res.set('Cache-Control', 'no-store');
    const credentials = await httpAuth.credentials(req as any, {
      allow: ['user'],
    });
    const key = await getAccessKey(credentials);
    const token = req.get('x-rhaap-access-token');

    // Each refresh writes its own result. An earlier request that finishes late
    // cannot restore access after a newer refresh has failed.
    const previous = await cache.get<RefreshAttempt>(key);
    const previousId =
      previous && (await readAttempt(key, previous.id)) !== undefined
        ? previous.id
        : undefined;
    const id = randomUUID();
    await cache.set(
      key,
      { id, ...(previousId && { previousId }) },
      { ttl: TEMPLATE_ACCESS_TTL_MS + LOOKUP_TIMEOUT_MS },
    );
    if (!token) {
      await cache.set(`${key}:${id}`, [], { ttl: TEMPLATE_ACCESS_TTL_MS });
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
      await cache.set(`${key}:${id}`, ids, { ttl: TEMPLATE_ACCESS_TTL_MS });
      res.status(204).end();
    } catch (error) {
      await cache.set(`${key}:${id}`, [], { ttl: TEMPLATE_ACCESS_TTL_MS });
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
    const latest = await cache.get<RefreshAttempt>(key);
    const ids =
      latest &&
      ((await readAttempt(key, latest.id)) ??
        (latest.previousId
          ? await readAttempt(key, latest.previousId)
          : undefined));
    res.json({ ids: ids ?? [] });
  });

  return router;
}
