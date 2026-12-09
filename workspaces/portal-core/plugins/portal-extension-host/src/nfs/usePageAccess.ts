import { useEffect, useMemo, useState } from 'react';
import { useApiHolder } from '@backstage/frontend-plugin-api';
import { portalContributionsApiRef } from '@ansible/portal-extension-api/alpha';
import { checkPageAccess, collectPageAccess } from './pageAccess';

/** Unrestricted pages stay discoverable; declared checks fail closed while unresolved. */
export function usePageAccess(pageIds: readonly string[]) {
  const apis = useApiHolder();
  const provider = apis.get(portalContributionsApiRef);
  const key = JSON.stringify(
    [...new Set(pageIds)].sort((a, b) => a.localeCompare(b)),
  );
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
    pending: ReadonlySet<string>;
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
      const allowed = new Set<string>();
      const pending = new Set<string>();
      const publish = () => {
        if (!cancelled && current === generation) {
          setState({
            apis,
            provider,
            key,
            allowed: new Set(allowed),
            pending: new Set(pending),
            error,
            loading: pending.size > 0,
          });
        }
      };
      try {
        const rules = collectPageAccess(provider?.pageAccess ?? []);
        for (const id of ids) {
          if (rules.some(rule => rule.page === id)) pending.add(id);
          else allowed.add(id);
        }
        publish();
        await Promise.all(
          ids.map(async id => {
            const rule = rules.find(item => item.page === id);
            if (!rule) return;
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
              if (decision) allowed.add(id);
            } catch {
              error = new Error('Unable to verify page access');
            } finally {
              clearTimeout(timer);
              pending.delete(id);
              publish();
            }
          }),
        );
      } catch {
        error = new Error('Unable to resolve page access policies');
        allowed.clear();
        pending.clear();
        publish();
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
  return {
    allowed: unrestricted,
    pending: new Set(
      (JSON.parse(key) as string[]).filter(id => !unrestricted.has(id)),
    ),
    loading: true,
    error: undefined,
  };
}
