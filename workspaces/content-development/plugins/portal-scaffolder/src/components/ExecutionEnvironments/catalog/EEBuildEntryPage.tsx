import { useCallback, useEffect, useState } from 'react';
import { Navigate, useNavigate, useParams } from 'react-router-dom';
import { stringifyEntityRef, type Entity } from '@backstage/catalog-model';
import { catalogApiRef } from '@backstage/plugin-catalog-react';
import { useApi } from '@backstage/core-plugin-api';
import { Backdrop, Box, CircularProgress } from '@material-ui/core';
import { EEBuildDialog } from './EEBuildDialog';
import { useEEBuildFlow } from './useEEBuildFlow';

/** Content Development-owned entry for building a saved EE definition from browsing. */
export function EEBuildEntryPage() {
  const { namespace, templateName } = useParams<{
    namespace: string;
    templateName: string;
  }>();
  const navigate = useNavigate();
  const catalogApi = useApi(catalogApiRef);
  const [entity, setEntity] = useState<Entity | null | undefined>(undefined);
  const {
    startBuildFlow,
    authBusy,
    hasPendingResume,
    pendingResumeFailed,
    permissionLoading,
    dialogOpen,
    buildEntity,
    scmToken,
    scmProvider,
    closeDialog,
  } = useEEBuildFlow();

  const returnToDefinition = useCallback(() => {
    if (templateName) {
      navigate(
        `/content/ee/definitions/${encodeURIComponent(
          namespace ?? 'default',
        )}/${encodeURIComponent(templateName)}`,
        { replace: true },
      );
      return;
    }
    navigate('/content/ee/definitions', { replace: true });
  }, [namespace, navigate, templateName]);

  useEffect(() => {
    let active = true;
    if (!templateName) {
      setEntity(null);
      return () => {
        active = false;
      };
    }
    setEntity(undefined);
    const entityRef = stringifyEntityRef({
      kind: 'Component',
      namespace: namespace ?? 'default',
      name: templateName,
    });
    void catalogApi
      .getEntityByRef(entityRef)
      .then(response => {
        if (!active) return;
        setEntity(response ?? null);
      })
      .catch(() => {
        if (active) setEntity(null);
      });
    return () => {
      active = false;
    };
  }, [catalogApi, namespace, templateName]);

  useEffect(() => {
    if (
      !entity ||
      pendingResumeFailed ||
      entity.metadata.name !== templateName ||
      (entity.metadata.namespace ?? 'default') !== (namespace ?? 'default') ||
      permissionLoading ||
      hasPendingResume
    ) {
      return undefined;
    }
    let active = true;
    void startBuildFlow(entity)
      .then(started => {
        if (active && !started) returnToDefinition();
      })
      .catch(() => {
        if (active) returnToDefinition();
      });
    return () => {
      active = false;
    };
  }, [
    entity,
    hasPendingResume,
    pendingResumeFailed,
    namespace,
    permissionLoading,
    returnToDefinition,
    startBuildFlow,
    templateName,
  ]);

  useEffect(() => {
    if (pendingResumeFailed) returnToDefinition();
  }, [pendingResumeFailed, returnToDefinition]);

  const handleClose = () => {
    closeDialog();
    returnToDefinition();
  };

  if (entity === undefined) {
    return (
      <Box display="flex" justifyContent="center" padding={4}>
        <CircularProgress />
      </Box>
    );
  }

  if (entity === null) {
    return (
      <Navigate
        to={
          templateName
            ? `/content/ee/definitions/${encodeURIComponent(
                namespace ?? 'default',
              )}/${encodeURIComponent(templateName)}`
            : '/content/ee/definitions'
        }
        replace
      />
    );
  }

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
        onClose={handleClose}
      />
    </Box>
  );
}
