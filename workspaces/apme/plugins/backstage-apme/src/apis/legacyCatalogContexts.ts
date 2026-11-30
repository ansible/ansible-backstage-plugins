import type { ReactNode } from 'react';
import type { Entity } from '@backstage/catalog-model';

/** Props used by APME's existing legacy catalog contributions. */
export type GitRepositoriesPageTabContext = {
  repositoryDetailPath: (entityName: string, ruleId?: string) => string;
};
export type GitRepositoryDetailTabContext = {
  entity: Entity;
  repoUrl: string | null;
  initialRuleFilter?: string;
  initialCategoryFilter?: string;
};
export type GitRepositoryDetailHeaderMenuContext =
  GitRepositoryDetailTabContext & {
    onCloseMenu: () => void;
    repositoriesCatalogPath?: string;
  };
export type GitRepositoryCatalogRowMenuContext = {
  entity: Entity;
  onCloseMenu: () => void;
  repositoriesCatalogPath?: string;
};
export type GitRepositoryCatalogColumnDefinition = {
  id: string;
  title: string;
  tooltip?: string;
  order: number;
  render: (entity: Entity) => ReactNode;
};
