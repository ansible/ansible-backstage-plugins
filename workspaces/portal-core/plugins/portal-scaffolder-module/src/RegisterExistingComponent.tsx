import {
  createExternalRouteRef,
  createTranslationRef,
  useRouteRef,
  useTranslationRef,
} from '@backstage/frontend-plugin-api';
import { catalogEntityCreatePermission } from '@backstage/plugin-catalog-common/alpha';
import { usePermission } from '@backstage/plugin-permission-react';
import { ButtonLink } from '@backstage/ui';
import { useLinkClickHandler, useMatch } from 'react-router-dom';
import type { RegistrationAccessOptions } from './registrationAccess';
import { useTemplatesPath } from './useTemplatesPath';

const catalogImportRouteRef = createExternalRouteRef({
  defaultTarget: 'catalog-import.importPage',
});

const registrationTranslationRef = createTranslationRef({
  id: 'portal-scaffolder-module.registration',
  messages: { addTemplate: 'Add template' },
});

function useUnrestrictedRegistrationAccess() {
  return { allowed: true, loading: false };
}

export function RegisterExistingComponent({
  useRegistrationAccess = useUnrestrictedRegistrationAccess,
}: Readonly<Partial<RegistrationAccessOptions>>) {
  const templatesPath = useTemplatesPath();
  const templatesMatch = useMatch(templatesPath ?? '/');
  const registrationAccess = useRegistrationAccess();

  const importRoute = useRouteRef(catalogImportRouteRef);
  const onImportClick = useLinkClickHandler<Element>(importRoute?.() ?? '');
  const { allowed, loading } = usePermission({
    permission: catalogEntityCreatePermission,
  });
  const { t } = useTranslationRef(registrationTranslationRef);

  if (
    templatesPath === undefined ||
    !templatesMatch ||
    !importRoute ||
    registrationAccess.loading ||
    !registrationAccess.allowed ||
    loading ||
    !allowed
  ) {
    return null;
  }

  return (
    <ButtonLink
      href={importRoute()}
      onClick={onImportClick}
      variant="secondary"
      size="small"
      style={{
        height: 36,
        padding: '4px 12px',
        border: '1px solid currentColor',
        borderRadius: 9999,
        boxSizing: 'border-box',
        color: 'var(--bui-bg-solid)',
      }}
    >
      {t('addTemplate')}
    </ButtonLink>
  );
}
