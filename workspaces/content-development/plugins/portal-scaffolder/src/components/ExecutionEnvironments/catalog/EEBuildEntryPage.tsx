import { useCallback, useEffect, useState } from 'react';
import { Navigate, useNavigate, useParams } from 'react-router-dom';
import type { Entity } from '@backstage/catalog-model';
import { catalogApiRef } from '@backstage/plugin-catalog-react';
import { useApi } from '@backstage/core-plugin-api';
import { Backdrop, Box, CircularProgress } from '@material-ui/core';
import { EEBuildDialog } from './EEBuildDialog';
import { useEEBuildFlow } from './useEEBuildFlow';

/** Content Development-owned entry for building a saved EE definition from browsing. */
export function EEBuildEntryPage() {
  const { templateName } = useParams<{ templateName: string }>();
  const navigate = useNavigate();
  const catalogApi = useApi(catalogApiRef);
  const [entity, setEntity] = useState<Entity | null | undefined>(undefined);
  const {
    startBuildFlow,
    authBusy,
    permissionLoading,
    dialogOpen,
    buildEntity,
    scmToken,
    scmProvider,
    closeDialog,
  } = useEEBuildFlow();

  const returnToDefinition = useCallback(() => {
    if (templateName) {
      navigate(`/content/ee/definitions/${templateName}`, { replace: true });
      return;
    }
    navigate('/content/ee/definitions', { replace: true });
  }, [navigate, templateName]);

  useEffect(() => {
    let active = true;
    if (!templateName) {
      setEntity(null);
      return () => {
        active = false;
      };
    }
    setEntity(undefined);
    void catalogApi
      .getEntities({
        filter: [
          {
            'metadata.name': templateName,
            kind: 'Component',
            'spec.type': 'execution-environment',
          },
        ],
      })
      .then(response => {
        if (!active) return;
        const items = Array.isArray(response) ? response : response.items || [];
        setEntity(items[0] ?? null);
      })
      .catch(() => {
        if (active) setEntity(null);
      });
    return () => {
      active = false;
    };
  }, [catalogApi, templateName]);

  useEffect(() => {
    if (!entity || entity.metadata.name !== templateName || permissionLoading) {
      return;
    }
    void startBuildFlow(entity)
      .then(started => {
        if (!started) returnToDefinition();
      })
      .catch(() => returnToDefinition());
  }, [
    entity,
    permissionLoading,
    returnToDefinition,
    startBuildFlow,
    templateName,
  ]);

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
            ? `/content/ee/definitions/${encodeURIComponent(templateName)}`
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
