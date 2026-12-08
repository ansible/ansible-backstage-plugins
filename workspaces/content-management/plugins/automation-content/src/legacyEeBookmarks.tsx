import { useRouteRef } from '@backstage/frontend-plugin-api';
import {
  LegacyScaffolderRedirectBlueprint,
  type LegacyScaffolderRedirectProps,
} from '@ansible/portal-extension-api/alpha';
import { useLocation, useParams } from 'react-router-dom';
import { controllerTemplatesRouteRef, eeDefinitionsRouteRef } from './routes';

function EeDefinitionsRedirect({ Redirect }: LegacyScaffolderRedirectProps) {
  const definitions = useRouteRef(eeDefinitionsRouteRef);
  const { templateName } = useParams();
  const path = definitions?.();
  if (!path || !templateName) {
    return <Redirect pathname={path} />;
  }
  const separator = path.endsWith('/') ? '' : '/';
  return (
    <Redirect
      pathname={`${path}${separator}${encodeURIComponent(templateName)}`}
    />
  );
}

function EeTemplatesRedirect({
  Redirect,
  templatesPath,
}: LegacyScaffolderRedirectProps) {
  const { search } = useLocation();
  const filters = new URLSearchParams(search);
  filters.delete('filters[type]');
  filters.set('filters[kind]', 'template');
  filters.set('filters[tags]', 'execution-environment');
  return <Redirect pathname={templatesPath} search={filters.toString()} />;
}

function ControllerPickerRedirect({ Redirect }: LegacyScaffolderRedirectProps) {
  const picker = useRouteRef(controllerTemplatesRouteRef);
  return <Redirect pathname={picker?.()} />;
}

export const legacyEeBookmarks = LegacyScaffolderRedirectBlueprint.make({
  name: 'ee-bookmarks',
  params: {
    routes: [
      { path: 'catalog/:templateName', component: EeDefinitionsRedirect },
      { path: 'ee/create', component: EeTemplatesRedirect },
      { path: 'ee/*', component: EeDefinitionsRedirect },
    ],
    templates: {
      matches: search =>
        new URLSearchParams(search).get('create') === 'use-in-controller',
      component: ControllerPickerRedirect,
    },
  },
});
