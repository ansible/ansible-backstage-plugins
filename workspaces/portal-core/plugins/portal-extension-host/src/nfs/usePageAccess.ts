import { useEffect, useMemo, useState } from 'react';
import { useApiHolder } from '@backstage/frontend-plugin-api';
import { portalContributionsApiRef } from '@ansible/portal-extension-api/alpha';
import { checkPageAccess, collectPageAccess } from './pageAccess';

/** Unrestricted pages stay discoverable; declared checks fail closed while unresolved. */
export function usePageAccess(pageIds: readonly string[]) {
  const apis = useApiHolder();
  const provider = apis.get(portalContributionsApiRef);
  const key = JSON.stringify([...new Set(pageIds)].sort());
  const unrestricted = useMemo(() => {
    try {
      const guarded = new Set(
        collectPageAccess(provider?.pageAccess ?? []).map(rule => rule.page),
      );
      return new Set(
        (JSON.parse(key) as string[]).filter(id => !guarded.has(id)),
      );
    } catch {
      return new Set<string>();
    }
  }, [provider, key]);
  const [state, setState] = useState<{
    apis: typeof apis;
    provider: typeof provider;
    key: string;
    allowed: ReadonlySet<string>;
    error?: Error;
    loading: boolean;
  }>();
  useEffect(() => {
    let cancelled = false;
    let generation = 0;
    const ids = JSON.parse(key) as string[];
    async function refresh() {
      const current = ++generation;
      setState(undefined);
      let error: Error | undefined;
      let allowed: string[] = [];
      try {
        const rules = collectPageAccess(provider?.pageAccess ?? []);
        const results = await Promise.all(
          ids.map(async id => {
            const rule = rules.find(item => item.page === id);
            if (!rule) return id;
            try {
              let timer: ReturnType<typeof setTimeout> | undefined;
              try {
                const decision = await Promise.race([
                  checkPageAccess(rule, apis),
                  new Promise<never>((_, reject) => {
                    timer = setTimeout(
                      () => reject(new Error('Page access timed out')),
                      10000,
                    );
                  }),
                ]);
                return decision ? id : undefined;
              } finally {
                clearTimeout(timer);
              }
            } catch {
              error = new Error('Unable to verify page access');
              return undefined;
            }
          }),
        );
        allowed = results.filter((id): id is string => id !== undefined);
      } catch {
        error = new Error('Unable to resolve page access policies');
      }
      if (!cancelled && current === generation) {
        setState({
          apis,
          provider,
          key,
          allowed: new Set(allowed),
          error,
          loading: false,
        });
      }
    }
    void refresh();
    window.addEventListener('focus', refresh);
    return () => {
      cancelled = true;
      window.removeEventListener('focus', refresh);
    };
  }, [apis, provider, key]);
  if (state?.apis === apis && state.provider === provider && state.key === key)
    return state;
  return { allowed: unrestricted, loading: true, error: undefined };
}
