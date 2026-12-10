import { useEffect, useMemo, useState } from 'react';
import { useApiHolder } from '@backstage/frontend-plugin-api';
import { portalContributionsApiRef } from '@ansible/portal-extension-api/alpha';
import { checkPageAccess, resolvePageAccess } from './pageAccess';

/** Unrestricted pages stay discoverable; declared checks fail closed while unresolved. */
export function usePageAccess(pageIds: readonly string[]) {
  const apis = useApiHolder();
  const provider = apis.get(portalContributionsApiRef);
  const key = JSON.stringify(
    [...new Set(pageIds)].sort((a, b) => a.localeCompare(b)),
  );
  const policies = useMemo(() => {
    const result = resolvePageAccess(provider?.pageAccess ?? []);
    const errors = [...(provider?.pageAccessErrors ?? []), ...result.errors];
    const denied = new Set(errors.map(error => error.page));
    const unscoped = errors.some(error => !error.page);
    return {
      rules: unscoped
        ? []
        : result.rules.filter(rule => !denied.has(rule.page)),
      denied,
      unscoped,
      error: errors.length
        ? new Error(
            `Invalid page access policies: ${errors.map(item => item.id).join(', ')}`,
          )
        : undefined,
    };
  }, [provider]);
  const unrestricted = useMemo(() => {
    if (policies.unscoped) return new Set<string>();
    const guarded = new Set([
      ...policies.rules.map(rule => rule.page),
      ...policies.denied,
    ]);
    return new Set(
      (JSON.parse(key) as string[]).filter(id => !guarded.has(id)),
    );
  }, [policies, key]);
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
      let error = policies.error;
      const allowed = new Set(unrestricted);
      const pending = new Set(
        ids.filter(id => policies.rules.some(rule => rule.page === id)),
      );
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
        const rules = policies.rules;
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
  }, [apis, provider, key, policies, unrestricted]);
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
