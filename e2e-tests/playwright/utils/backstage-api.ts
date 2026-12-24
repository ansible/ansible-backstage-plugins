import { Page, Response } from '@playwright/test';

/**
 * Captures the identity token from a refresh initiated by the frontend.
 * Observing the existing auth client avoids competing refresh-token rotations.
 * Authentication failures remain failures; this helper does not reauthenticate.
 *
 * @param page - Page in an authenticated browser context.
 * @param refreshTimeoutMs - Maximum wait for the refresh response and body after navigation.
 * @param navigationTimeoutMs - Separate budget for navigation to reach DOMContentLoaded.
 * @returns The Backstage identity token returned by the frontend refresh.
 */
export async function getBackstageToken(
  page: Page,
  refreshTimeoutMs = 20000,
  navigationTimeoutMs = 30000,
): Promise<string> {
  const origin = new URL(process.env.BASE_URL || 'http://localhost:7071')
    .origin;
  const provider = process.env.BACKSTAGE_AUTH_PROVIDER ?? 'rhaap';
  const authEnv = process.env.BACKSTAGE_AUTH_ENV ?? 'production';
  let onResponse: (response: Response) => void;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let matched = false;

  const captured = new Promise<string>((resolve, reject) => {
    onResponse = response => {
      const url = new URL(response.url());
      if (
        matched ||
        response.request().method() !== 'GET' ||
        url.origin !== origin ||
        url.pathname !== `/api/auth/${provider}/refresh` ||
        url.searchParams.get('env') !== authEnv
      ) {
        return;
      }
      // Preserve the first frontend auth outcome, including errors. A later
      // sign-in or refresh must not hide an invalid authenticated session.
      matched = true;
      if (response.status() !== 200) {
        reject(
          new Error(
            `Frontend authentication refresh failed (HTTP ${response.status()})`,
          ),
        );
        return;
      }
      void response.json().then(
        data => {
          const token = data?.backstageIdentity?.token;
          if (typeof token !== 'string' || !token.trim()) {
            reject(
              new Error(
                'Frontend authentication refresh returned no identity token',
              ),
            );
            return;
          }
          resolve(token);
        },
        () =>
          reject(
            new Error(
              'Could not read frontend authentication refresh response',
            ),
          ),
      );
    };
    page.on('response', onResponse);
  }).then(
    token => ({ token, error: undefined }),
    error => ({ token: undefined, error }),
  );

  try {
    // Subscribe before navigation so an immediate frontend refresh is captured.
    await page.goto('/self-service/catalog', {
      waitUntil: 'domcontentloaded',
      timeout: navigationTimeoutMs,
    });
    // Navigation must not consume the refresh budget. The listener above still
    // captures responses that arrive before DOMContentLoaded.
    const result = await Promise.race([
      captured,
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () =>
            reject(
              new Error(
                'Timed out waiting for frontend authentication refresh',
              ),
            ),
          refreshTimeoutMs,
        );
      }),
    ]);
    if (result.error) throw result.error;
    return result.token!;
  } finally {
    clearTimeout(timer);
    page.off('response', onResponse!);
  }
}

/**
 * Helper to make authenticated catalog API requests.
 * Uses page.evaluate to include the browser context's session cookies.
 */
export async function catalogFetch(
  page: Page,
  path: string,
  token: string,
): Promise<{ status: number; ok: boolean; body: any }> {
  return page.evaluate(
    async ({ path: p, token: t }) => {
      const res = await fetch(`/api/catalog${p}`, {
        headers: { Authorization: `Bearer ${t}` },
      });
      const text = await res.text();
      let body;
      try {
        body = JSON.parse(text);
      } catch {
        body = text;
      }
      return { status: res.status, ok: res.ok, body };
    },
    { path, token },
  );
}

/**
 * Helper using page.request (kept for backward compat but may not include cookies).
 */
export async function catalogRequest(page: Page, path: string, token: string) {
  return page.request.get(`/api/catalog${path}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
}

export type OrgGroupRef = {
  namespace: string;
  name: string;
};

function parseOrgGroups(body: any): OrgGroupRef[] {
  const groups: any[] = Array.isArray(body) ? body : (body?.items ?? []);
  return groups
    .map((g: any) => ({
      namespace: g.metadata?.namespace as string | undefined,
      name: g.metadata?.name as string | undefined,
    }))
    .filter(
      (g: {
        namespace: string | undefined;
        name: string | undefined;
      }): g is OrgGroupRef => Boolean(g.namespace && g.name),
    );
}

/**
 * Discovers organization Group entities from the catalog API.
 * Flag-on names are `aap-org-{id}` in namespace `aap-{id}`; do not assume
 * metadata.name equals metadata.namespace.
 */
export async function discoverOrgGroups(
  page: Page,
  token: string,
): Promise<OrgGroupRef[]> {
  const result = await catalogFetch(
    page,
    '/entities?filter=kind=Group,spec.type=organization&limit=100',
    token,
  );
  if (!result.ok) return [];
  return parseOrgGroups(result.body);
}

/**
 * Discovers org namespaces dynamically from the catalog API.
 * Queries for Group entities with spec.type=organization and returns
 * their namespace slugs. Works on any AAP instance without hardcoding.
 */
export async function discoverOrgNamespaces(
  page: Page,
  token: string,
): Promise<string[]> {
  const groups = await discoverOrgGroups(page, token);
  return [...new Set(groups.map(g => g.namespace))];
}

export async function findCatalogUserByAapUsername(
  page: Page,
  token: string,
  username: string,
): Promise<any | undefined> {
  const result = await catalogFetch(
    page,
    '/entities?filter=kind=User&limit=1000',
    token,
  );
  if (!result.ok) return undefined;
  const users: any[] = Array.isArray(result.body)
    ? result.body
    : (result.body?.items ?? []);
  return users.find(
    user =>
      user.metadata?.annotations?.['ansible.com/aap-username'] === username,
  );
}
