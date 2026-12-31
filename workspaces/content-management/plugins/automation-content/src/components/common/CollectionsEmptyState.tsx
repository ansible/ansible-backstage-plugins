import type { ReactNode } from 'react';
import { Link } from '@material-ui/core';
import SearchIcon from '@material-ui/icons/Search';
import SettingsIcon from '@material-ui/icons/Settings';
import OpenInNewIcon from '@material-ui/icons/OpenInNew';
import {
  EmptyStateView,
  useIsSuperuser,
  useSharedStyles,
} from '@ansible/portal-plugin-sdk';
import { CONFIGURATION_DOCS_URL } from './constants';

export interface CollectionsEmptyStateProps {
  hasConfiguredSources?: boolean | null;
  repositoryFilter?: boolean;
  configDocsUrl?: string;
}

function collectionGuidance(
  props: CollectionsEmptyStateProps,
  administrator: boolean,
) {
  if (props.repositoryFilter) {
    return {
      title: 'No collections discovered from this repository',
      description:
        'Collections from this repository will appear here after the catalog sync discovers them.',
    };
  }
  if (props.hasConfiguredSources === false) {
    return {
      title: 'No content sources configured',
      description: administrator
        ? 'No content sources are defined in the application configuration. To view collections, configure a provider in the app-config.yaml file.'
        : 'Content sources are not currently configured for this environment. Contact your organization administrator to add content providers.',
    };
  }
  return {
    title: 'No Collections Found',
    description: administrator
      ? 'No collections were retrieved from the configured sources. Use the Sync resources icon in the masthead to refresh the catalog.'
      : 'No collections are available in the catalog. Contact your organization administrator to sync the content sources.',
  };
}

/** Collection-specific guidance for scaffolder catalog consumers. */
export const CollectionsEmptyState = (props: CollectionsEmptyStateProps) => {
  const { isSuperuser } = useIsSuperuser();
  const classes = useSharedStyles();
  const guidance = collectionGuidance(props, isSuperuser);
  const needsConfiguration = props.hasConfiguredSources === false;
  const Icon =
    !props.repositoryFilter && needsConfiguration ? SettingsIcon : SearchIcon;
  let actions: ReactNode;
  if (!props.repositoryFilter && isSuperuser) {
    if (needsConfiguration) {
      actions = (
        <Link
          href={props.configDocsUrl ?? CONFIGURATION_DOCS_URL}
          target="_blank"
          rel="noopener noreferrer"
          className={classes.emptyStateDocsLink}
        >
          View Documentation
          <OpenInNewIcon className={classes.emptyStateDocsIcon} />
        </Link>
      );
    }
  }
  return (
    <EmptyStateView
      {...guidance}
      icon={<Icon fontSize="inherit" />}
      actions={actions}
    />
  );
};
