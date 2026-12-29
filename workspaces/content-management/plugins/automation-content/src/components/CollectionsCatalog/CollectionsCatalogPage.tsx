import { Page, Content } from '@backstage/core-components';
import { Navigate, Route, Routes } from 'react-router-dom';
import { RequirePermission } from '@backstage/plugin-permission-react';
import { collectionsViewPermission } from '@ansible/automation-content-common/permissions';
import { PageHeaderSection } from './PageHeaderSection';
import { CollectionDetailsPage } from './CollectionDetailsPage';
import { CollectionsContent } from './CollectionsListPage';

export const CollectionsCatalogPage = () => (
  <Page themeId="app">
    <Content>
      <PageHeaderSection />
      <CollectionsContent />
    </Content>
  </Page>
);

export const CollectionsRoutesPage = () => (
  <RequirePermission permission={collectionsViewPermission}>
    <Routes>
      <Route index element={<CollectionsCatalogPage />} />
      <Route path=":collectionName" element={<CollectionDetailsPage />} />
      <Route path="*" element={<Navigate to="." replace />} />
    </Routes>
  </RequirePermission>
);
