import { PageHeader } from '@ansible/portal-plugin-sdk';
import { COLLECTION_TOOLTIP, COLLECTION_DESCRIPTION } from './constants';

export const PageHeaderSection = () => (
  <PageHeader
    title="Collections"
    tooltip={COLLECTION_TOOLTIP}
    description={COLLECTION_DESCRIPTION}
  />
);
