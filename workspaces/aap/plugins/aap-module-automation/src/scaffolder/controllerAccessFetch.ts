import {
  AAP_BACKEND_PLUGIN_ID,
  AAP_TEMPLATE_ACCESS_PATH,
} from '@ansible/aap-common/constants';
import type { AapAuthApi } from '@ansible/portal-extension-api';
import {
  createFetchApi,
  FetchMiddlewares,
  type FetchMiddleware,
} from '@backstage/core-app-api';
import {
  SessionState,
  type ConfigApi,
  type DiscoveryApi,
  type IdentityApi,
} from '@backstage/core-plugin-api';

const protectedPlugins = ['catalog', 'scaffolder', 'search'];
const refreshEveryMs = 60_000;
const retryAfterMs = 5_000;
const refreshTimeoutMs = 8_000;

export function createControllerAccessFetchApi({
  config,
  discoveryApi,
  identityApi,
  aapAuth,
  baseImplementation,
}: {
  config: ConfigApi;
  discoveryApi: DiscoveryApi;
  identityApi: IdentityApi;
  aapAuth: Pick<AapAuthApi, 'getAccessToken' | 'sessionState$'>;
  baseImplementation?: typeof fetch;
}) {
  return createFetchApi({
    baseImplementation,
    middleware: [
      FetchMiddlewares.resolvePluginProtocol({ discoveryApi }),
      FetchMiddlewares.injectIdentityAuth({ config, identityApi }),
      createControllerAccessFetchMiddleware({ config, discoveryApi, aapAuth }),
    ],
  });
}

function trimTrailingSlashes(value: string): string {
  let end = value.length;
  while (value[end - 1] === '/') end -= 1;
  return value.slice(0, end);
}

function isPluginRequest(url: URL, base: URL): boolean {
  const path = trimTrailingSlashes(base.pathname);
  return (
    url.origin === base.origin &&
    (url.pathname === path || url.pathname.startsWith(`${path}/`))
  );
}

/** Run after Backstage's identity middleware so both requests use one credential. */
function createControllerAccessFetchMiddleware({
  config,
  discoveryApi,
  aapAuth,
}: {
  config: ConfigApi;
  discoveryApi: DiscoveryApi;
  aapAuth: Pick<AapAuthApi, 'getAccessToken' | 'sessionState$'>;
}): FetchMiddleware {
  return {
    apply(next) {
      if (!config.getOptionalBoolean('ansible.rhaap.enforceTemplateAccess')) {
        return next;
      }

      const pending = new Map<
        string,
        { attempt: Promise<void>; controller: AbortController }
      >();
      let lastAttempt: { bearer: string; refreshAfter: number } | undefined;
      let session: SessionState | undefined;

      // This middleware and the auth API share the app's lifetime. Invalidate
      // local freshness on a session change and cancel pending work on sign-out.
      aapAuth.sessionState$().subscribe(state => {
        if (session === state) return;
        session = state;
        lastAttempt = undefined;
        if (state === SessionState.SignedOut) {
          for (const { controller } of pending.values()) controller.abort();
        }
      });

      async function publishAccess(bearer: string, signal: AbortSignal) {
        try {
          const token = await aapAuth.getAccessToken(undefined, {
            optional: true,
          });
          if (!token || signal.aborted) return false;
          const aapUrl = await discoveryApi.getBaseUrl(AAP_BACKEND_PLUGIN_ID);
          if (signal.aborted) return false;
          const response = await next(
            `${trimTrailingSlashes(aapUrl)}${AAP_TEMPLATE_ACCESS_PATH}`,
            {
              method: 'POST',
              headers: {
                Authorization: bearer,
                'X-RHAAP-Access-Token': token,
              },
              redirect: 'error',
              signal,
            },
          );
          return response.ok;
        } catch {
          // Catalog applies the server-side access check even if refresh fails.
          return false;
        }
      }

      function ensureAccess(bearer: string): Promise<void> | undefined {
        if (session === SessionState.SignedOut) return undefined;
        const existing = pending.get(bearer);
        if (existing && !existing.controller.signal.aborted) {
          return existing.attempt;
        }
        if (
          lastAttempt?.bearer === bearer &&
          lastAttempt.refreshAfter > Date.now()
        ) {
          return undefined;
        }

        const controller = new AbortController();
        const signal = AbortSignal.any([
          controller.signal,
          AbortSignal.timeout(refreshTimeoutMs),
        ]);
        const deadline = new Promise<boolean>(resolve => {
          signal.addEventListener('abort', () => resolve(false), {
            once: true,
          });
        });
        const attempt = Promise.race([publishAccess(bearer, signal), deadline])
          .then(published => {
            if (controller.signal.aborted) return;
            lastAttempt = {
              bearer,
              refreshAfter:
                Date.now() + (published ? refreshEveryMs : retryAfterMs),
            };
          })
          .finally(() => {
            if (pending.get(bearer)?.controller === controller) {
              pending.delete(bearer);
            }
          });
        pending.set(bearer, { attempt, controller });
        return attempt;
      }

      return async (input, init) => {
        const request = new Request(input, init);
        const bearer = request.headers.get('authorization');
        if (bearer?.startsWith('Bearer ') && !request.signal.aborted) {
          const url = new URL(request.url);
          if (
            request.method === 'POST' &&
            url.pathname.endsWith(AAP_TEMPLATE_ACCESS_PATH)
          ) {
            const aapUrl = await discoveryApi
              .getBaseUrl(AAP_BACKEND_PLUGIN_ID)
              .then(
                base =>
                  new URL(
                    `${trimTrailingSlashes(base)}${AAP_TEMPLATE_ACCESS_PATH}`,
                  ),
              )
              .catch(() => undefined);
            if (
              aapUrl?.origin === url.origin &&
              aapUrl.pathname === url.pathname
            ) {
              const response = await next(request);
              // The initial and periodic refreshes already published access
              // for this exact bearer. Reuse that result for the next read.
              if (
                response.ok &&
                request.headers.has('x-rhaap-access-token') &&
                session !== SessionState.SignedOut &&
                !request.signal.aborted
              ) {
                lastAttempt = {
                  bearer,
                  refreshAfter: Date.now() + refreshEveryMs,
                };
              }
              return response;
            }
          }
          const bases = await Promise.allSettled(
            protectedPlugins.map(
              async pluginId =>
                new URL(await discoveryApi.getBaseUrl(pluginId)),
            ),
          );
          if (
            bases.some(
              base =>
                base.status === 'fulfilled' && isPluginRequest(url, base.value),
            )
          ) {
            await ensureAccess(bearer);
          }
        }
        return next(request);
      };
    },
  };
}
