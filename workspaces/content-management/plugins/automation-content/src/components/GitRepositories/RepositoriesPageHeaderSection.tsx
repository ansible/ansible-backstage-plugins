import type { ReactNode } from 'react';
import { PageHeader } from '@ansible/portal-plugin-sdk';
import { REPO_TOOLTIP, REPO_DESCRIPTION } from './constants';

export const RepositoriesPageHeaderSection = ({
  actions,
}: {
  actions?: ReactNode;
}) => (
  <PageHeader
    title="Git Repositories"
    tooltip={REPO_TOOLTIP}
    description={REPO_DESCRIPTION}
    actions={actions}
  />
);
