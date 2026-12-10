import { Fragment, useEffect, useState, type PropsWithChildren } from 'react';
import {
  fetchApiRef,
  useApi,
  useAppNode,
} from '@backstage/frontend-plugin-api';
import { useHref, useLocation, useNavigate, useParams } from 'react-router-dom';
import { subscribeToJobTemplateSuccess } from './ScaffolderSyncNow';

export const TEMPLATES_SUBPAGE_ID = 'sub-page:scaffolder/templates';

export function TemplatesListRefresh({
  children,
}: Readonly<PropsWithChildren>) {
  const node = useAppNode();
  const { '*': subPath } = useParams();
  if (node?.spec.id !== TEMPLATES_SUBPAGE_ID || subPath) {
    return <>{children}</>;
  }
  return <RefreshBoundary>{children}</RefreshBoundary>;
}

function RefreshBoundary({ children }: Readonly<PropsWithChildren>) {
  const fetchApi = useApi(fetchApiRef);
  const { pathname, search, hash, state, key } = useLocation();
  const href = useHref(pathname);
  const navigate = useNavigate();
  const [refresh, setRefresh] = useState<{
    revision: number;
    waitForLocationKey?: string;
  }>({ revision: 0 });

  useEffect(
    () =>
      subscribeToJobTemplateSuccess(fetchApi, () => {
        // Catalog records its current filters directly in browser history. React
        // Router needs those values before the new list reads its initial state.
        const browserPath = new URL(href, window.location.href).pathname;
        const currentSearch =
          window.location.pathname === browserPath
            ? window.location.search
            : search;
        const restoreSearch = currentSearch !== search;
        if (restoreSearch) {
          navigate(
            { pathname, search: currentSearch, hash },
            { replace: true, state },
          );
        }
        setRefresh(current => ({
          revision: current.revision + 1,
          waitForLocationKey: restoreSearch ? key : undefined,
        }));
      }),
    [fetchApi, hash, href, key, navigate, pathname, search, state],
  );

  // The native subpage has no slot inside its EntityListProvider. Remount the
  // installed list only after any router update that restores its filters.
  const revision =
    refresh.waitForLocationKey === key
      ? refresh.revision - 1
      : refresh.revision;
  return <Fragment key={revision}>{children}</Fragment>;
}
