import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type PropsWithChildren,
} from 'react';
import {
  configApiRef,
  discoveryApiRef,
  fetchApiRef,
  SessionState,
  useApi,
  useApiHolder,
} from '@backstage/core-plugin-api';
import { AppRootWrapperBlueprint } from '@backstage/plugin-app-react';
import type { ExtensionDefinition } from '@backstage/frontend-plugin-api';
import { rhAapAuthApiRef } from '@ansible/portal-extension-api';
import {
  AAP_BACKEND_PLUGIN_ID,
  AAP_TEMPLATE_ACCESS_PATH,
} from './templateAccessEndpoint';

const REFRESH_INTERVAL_MS = 60_000;
const ControllerTemplateAccessContext = createContext<
  (() => Promise<void>) | undefined
>(undefined);

export function useRefreshControllerTemplateAccess() {
  return useContext(ControllerTemplateAccessContext);
}

function ControllerTemplateAccess({ children }: Readonly<PropsWithChildren>) {
  const auth = useApiHolder().get(rhAapAuthApiRef);
  const discovery = useApi(discoveryApiRef);
  const fetchApi = useApi(fetchApiRef);
  const [ready, setReady] = useState(false);
  const refreshRef = useRef<() => Promise<void>>();
  const refresh = useCallback(
    () => refreshRef.current?.() ?? Promise.resolve(),
    [],
  );

  useEffect(() => {
    if (!auth) {
      setReady(true);
      return undefined;
    }
    const aapAuth = auth;
    let closed = false;
    let controller: AbortController | undefined;
    let pending: Promise<void> | undefined;
    let queued: Promise<void> | undefined;
    let hasPublishedAccess = false;

    async function refreshAccess(signal: AbortSignal, clear: boolean) {
      try {
        // Users signed in through another provider can still use Git templates.
        const token = clear
          ? undefined
          : await aapAuth
              .getAccessToken(undefined, { optional: true })
              .catch(() => undefined);
        if (signal.aborted || (!token && !clear && !hasPublishedAccess)) return;
        const aapUrl = await discovery.getBaseUrl(AAP_BACKEND_PLUGIN_ID);
        const response = await fetchApi.fetch(
          `${aapUrl}${AAP_TEMPLATE_ACCESS_PATH}`,
          {
            method: 'POST',
            headers: token ? { 'X-RHAAP-Access-Token': token } : undefined,
            signal,
          },
        );
        if (!signal.aborted && response.ok) hasPublishedAccess = Boolean(token);
      } catch {
        // Catalog enforces template visibility even when this request fails.
      }
    }

    function refreshOnce(sessionState?: SessionState) {
      if (pending !== undefined && sessionState === undefined) return pending;
      controller?.abort();
      const request = new AbortController();
      controller = request;
      const aborted = new Promise<void>(resolve => {
        request.signal.addEventListener('abort', () => resolve(), {
          once: true,
        });
      });
      const timeout = window.setTimeout(() => request.abort(), 8_000);
      pending = Promise.race([
        refreshAccess(request.signal, sessionState === SessionState.SignedOut),
        aborted,
      ]).finally(() => {
        window.clearTimeout(timeout);
        if (controller === request) {
          pending = undefined;
          if (!closed) setReady(true);
        }
      });
      return pending;
    }

    const refreshOnFocus = () => {
      void refreshOnce();
    };
    refreshRef.current = () => {
      if (pending === undefined) return refreshOnce();
      // Explicit refreshes follow sync completion and need a lookup that
      // started after that event. Background refreshes still share pending.
      queued ??= pending.then(() => {
        queued = undefined;
        if (!closed) return refreshOnce();
        return undefined;
      });
      return queued;
    };
    refreshOnFocus();
    const interval = window.setInterval(refreshOnFocus, REFRESH_INTERVAL_MS);
    window.addEventListener('focus', refreshOnFocus);
    let lastSessionState: SessionState | undefined;
    const subscription = aapAuth.sessionState$().subscribe(state => {
      if (lastSessionState !== undefined && state !== lastSessionState) {
        void refreshOnce(state);
      }
      lastSessionState = state;
    });
    return () => {
      closed = true;
      controller?.abort();
      refreshRef.current = undefined;
      window.clearInterval(interval);
      window.removeEventListener('focus', refreshOnFocus);
      subscription.unsubscribe();
    };
  }, [auth, discovery, fetchApi]);

  if (!ready) return <output>Loading template access…</output>;
  return (
    <ControllerTemplateAccessContext.Provider value={refresh}>
      {children}
    </ControllerTemplateAccessContext.Provider>
  );
}

export const controllerTemplateAccess: ExtensionDefinition =
  AppRootWrapperBlueprint.make({
    name: 'controller-template-access',
    params: {
      component: function ControllerTemplateAccessWrapper({ children }) {
        const config = useApi(configApiRef);
        return config.getOptionalBoolean(
          'ansible.rhaap.enforceTemplateAccess',
        ) ? (
          <ControllerTemplateAccess>{children}</ControllerTemplateAccess>
        ) : (
          <>{children}</>
        );
      },
    },
  });
