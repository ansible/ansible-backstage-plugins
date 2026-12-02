import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Navigate,
  useNavigate,
  useParams,
  useSearchParams,
} from 'react-router-dom';
import {
  stringifyEntityRef,
  parseEntityRef,
  type Entity,
} from '@backstage/catalog-model';
import { catalogApiRef, entityRouteRef } from '@backstage/plugin-catalog-react';
import { useApi } from '@backstage/core-plugin-api';
import { useRouteRef } from '@backstage/frontend-plugin-api';
import { convertLegacyRouteRef } from '@backstage/core-compat-api';
import { Backdrop, Box, CircularProgress } from '@material-ui/core';
import { WarningPanel } from '@backstage/core-components';
import { resolveEntityWorkflowReturnPath } from '@ansible/portal-extension-host/alpha';
import { EEBuildDialog } from './EEBuildDialog';
import { useEEBuildFlow } from './useEEBuildFlow';
import { isEntityBuildable } from './helpers';

const catalogEntityRouteRef = convertLegacyRouteRef(entityRouteRef);

/** Reset credentials and asynchronous state whenever the selected entity changes. */
export function EEBuildEntryPage() {
  const { entityRef = '' } = useParams<{ entityRef: string }>();
  let canonicalRef = entityRef;
  try {
    canonicalRef = stringifyEntityRef(parseEntityRef(entityRef));
  } catch {
    /* The page reports an invalid entity below. */
  }
  return <BuildEntry key={canonicalRef} entityRef={canonicalRef} />;
}

function BuildEntry({ entityRef }: Readonly<{ entityRef: string }>) {
  const navigate = useNavigate();
  const workflowActive = useRef(false);
  useEffect(() => {
    workflowActive.current = true;
    return () => {
      workflowActive.current = false;
    };
  }, []);
  const [params] = useSearchParams();
  const catalogRoute = useRouteRef(catalogEntityRouteRef);
  const catalogApi = useApi(catalogApiRef);
  const [entity, setEntity] = useState<Entity | null>();
  const [startFailed, setStartFailed] = useState(false);
  const safeReturn = resolveEntityWorkflowReturnPath(params.get('returnTo'));
  let fallback: string | undefined;
  try {
    fallback = catalogRoute?.(parseEntityRef(entityRef));
  } catch {
    /* Show an error for malformed identities. */
  }
  const returnPath = safeReturn ?? fallback;
  const returnToOrigin = useCallback(() => {
    if (workflowActive.current && returnPath)
      navigate(returnPath, { replace: true });
  }, [navigate, returnPath]);
  const {
    startBuildFlow,
    authBusy,
    pendingResumeStatus,
    permissionLoading,
    dialogOpen,
    buildEntity,
    scmToken,
    scmProvider,
    closeDialog,
  } = useEEBuildFlow(entityRef);

  useEffect(() => {
    let active = true;
    let ref: string;
    try {
      ref = stringifyEntityRef(parseEntityRef(entityRef));
    } catch {
      setEntity(null);
      return undefined;
    }
    void catalogApi
      .getEntityByRef(ref)
      .then(found => {
        if (active)
          setEntity(
            found &&
              stringifyEntityRef(found) === ref &&
              isEntityBuildable(found)
              ? found
              : null,
          );
      })
      .catch(() => {
        if (active) setEntity(null);
      });
    return () => {
      active = false;
    };
  }, [catalogApi, entityRef]);

  useEffect(() => {
    if (
      !entity ||
      pendingResumeStatus !== 'none' ||
      startFailed ||
      permissionLoading
    )
      return undefined;
    let active = true;
    void startBuildFlow(entity)
      .then(started => {
        if (active && !started) {
          setStartFailed(true);
          returnToOrigin();
        }
      })
      .catch(() => {
        if (active) {
          setStartFailed(true);
          returnToOrigin();
        }
      });
    return () => {
      active = false;
    };
  }, [
    entity,
    pendingResumeStatus,
    startFailed,
    permissionLoading,
    returnToOrigin,
    startBuildFlow,
  ]);

  useEffect(() => {
    if (pendingResumeStatus === 'failed') returnToOrigin();
  }, [pendingResumeStatus, returnToOrigin]);

  if (entity === undefined)
    return (
      <Box display="flex" justifyContent="center" padding={4}>
        <CircularProgress />
      </Box>
    );
  if (entity === null || pendingResumeStatus === 'failed' || startFailed)
    return returnPath ? (
      <Navigate to={returnPath} replace />
    ) : (
      <WarningPanel title="Build unavailable">
        Open Build from a saved execution environment definition.
      </WarningPanel>
    );
  return (
    <Box padding={2}>
      <Backdrop open={authBusy} style={{ zIndex: 1400, color: '#fff' }}>
        <CircularProgress color="inherit" />
      </Backdrop>
      <EEBuildDialog
        open={dialogOpen}
        entity={buildEntity}
        scmToken={scmToken}
        scmProvider={scmProvider}
        onClose={() => {
          if (workflowActive.current) {
            closeDialog();
            returnToOrigin();
          }
        }}
      />
    </Box>
  );
}
