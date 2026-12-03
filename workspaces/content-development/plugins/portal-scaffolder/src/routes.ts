import { createRouteRef, createSubRouteRef } from '@backstage/core-plugin-api';
import { createExternalRouteRef } from '@backstage/frontend-plugin-api';
import { portalScaffolderRoutePaths } from '@ansible/portal-scaffolder-common';

export const rootRouteRef = createRouteRef({
  id: 'self-service',
});

export const eeRouteRef = createRouteRef({
  id: 'self-service/ee',
});

export const templatesRouteRef = createRouteRef({
  id: 'self-service/templates',
});

export const selectedTemplateRouteRef = createSubRouteRef({
  id: 'self-service/selected-template',
  parent: rootRouteRef,
  path: portalScaffolderRoutePaths.selectedTemplate,
});

export const legacyCatalogImportRoute = 'register';
export const legacyCatalogImportPath = `/self-service/${legacyCatalogImportRoute}`;

export const nativeScaffolderTemplateRouteRef = createExternalRouteRef({
  params: ['namespace', 'templateName'],
  defaultTarget: 'scaffolder.selectedTemplate',
});

/** Host scaffolder catalog filtered to execution environment templates. */
export const eeTemplateCatalogPath =
  '/create/templates?filters%5Bkind%5D=template&filters%5Btags%5D=execution-environment';
