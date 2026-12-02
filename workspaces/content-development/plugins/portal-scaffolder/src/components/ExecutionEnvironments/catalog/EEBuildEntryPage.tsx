import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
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
    if (!templateName) {
      setEntity(null);
      return;
    }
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
        const items = Array.isArray(response) ? response : response.items || [];
        setEntity(items[0] ?? null);
      })
      .catch(() => setEntity(null));
  }, [catalogApi, templateName]);

  useEffect(() => {
    if (!entity) return;
    void startBuildFlow(entity).catch(() => returnToDefinition());
  }, [entity, returnToDefinition, startBuildFlow]);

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
