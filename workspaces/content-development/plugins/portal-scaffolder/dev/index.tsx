import { createDevApp } from '@backstage/dev-utils';
import { AapAuthApi } from '@ansible/aap-app-auth';
import { ScmAuth } from '@backstage/integration-react';
import { CatalogEntityPage, catalogPlugin } from '@backstage/plugin-catalog';
import { catalogImportPlugin } from '@backstage/plugin-catalog-import';
import { selfServicePlugin, SelfServicePage } from '../src/plugin';

createDevApp()
  .registerApi(AapAuthApi)
  .registerApi(ScmAuth.createDefaultApiFactory())
  .registerPlugin(selfServicePlugin)
  .registerPlugin(catalogPlugin)
  .registerPlugin(catalogImportPlugin)
  .addPage({
    element: <SelfServicePage />,
    title: 'Root Page',
    path: '/self-service',
  })
  .addPage({
    element: <CatalogEntityPage />,
    path: '/catalog/:namespace/:kind/:name',
  })
  .render();
