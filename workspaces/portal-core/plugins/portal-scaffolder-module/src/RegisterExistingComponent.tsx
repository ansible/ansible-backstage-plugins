import {
  appTreeApiRef,
  coreExtensionData,
  createExternalRouteRef,
  createTranslationRef,
  useApi,
  useRouteRef,
  useTranslationRef,
} from '@backstage/frontend-plugin-api';
import { catalogEntityCreatePermission } from '@backstage/plugin-catalog-common/alpha';
import { usePermission } from '@backstage/plugin-permission-react';
import Button from '@mui/material/Button';
import { Link, useMatch, useResolvedPath } from 'react-router-dom';

const catalogImportRouteRef = createExternalRouteRef({
  defaultTarget: 'catalog-import.importPage',
});

const registrationTranslationRef = createTranslationRef({
  id: 'portal-scaffolder-module.registration',
  messages: { addTemplate: 'Add template' },
});

export function RegisterExistingComponent() {
  const { tree } = useApi(appTreeApiRef).getTree();
  const templatesPath = tree.nodes
    .get('sub-page:scaffolder/templates')
    ?.instance?.getData(coreExtensionData.routePath);
  const { pathname } = useResolvedPath(
    templatesPath?.replace(/^\/+/, '') || '.',
  );
  const templatesMatch = useMatch(pathname);

  const importRoute = useRouteRef(catalogImportRouteRef);
  const { allowed, loading } = usePermission({
    permission: catalogEntityCreatePermission,
  });
  const { t } = useTranslationRef(registrationTranslationRef);

  if (
    templatesPath === undefined ||
    !templatesMatch ||
    !importRoute ||
    loading ||
    !allowed
  ) {
    return null;
  }

  return (
    <Button
      component={Link}
      to={importRoute()}
      variant="outlined"
      color="primary"
    >
      {t('addTemplate')}
    </Button>
  );
}
