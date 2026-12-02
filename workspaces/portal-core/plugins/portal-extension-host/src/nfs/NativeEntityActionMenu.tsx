import { useAvailableContributionActions } from './useAvailableContributionActions';
import { useState } from 'react';
import { Button, Menu } from '@material-ui/core';
import ArrowDropDownIcon from '@material-ui/icons/ArrowDropDown';
import type { useNativeEntityPage } from './useNativeEntityPage';
import { PortalContributionAction } from './PortalContributionAction';
import { ErrorBoundary } from '../ErrorBoundary';
import { stringifyEntityRef } from '@backstage/catalog-model';

type Contributions = NonNullable<ReturnType<typeof useNativeEntityPage>>;
type ActionItemsProps = Readonly<{
  contributions: Contributions;
  onSubjectRemoved?: () => void;
  onClose?: () => void;
}>;

/** Compose contributed items into a feature-owned menu without a second trigger. */
export function NativeEntityActionItems({
  contributions,
  onSubjectRemoved,
  onClose,
}: ActionItemsProps) {
  const actions = useAvailableContributionActions(contributions.actions);
  return (
    <>
      {actions.map(action => (
        <ErrorBoundary
          key={`${stringifyEntityRef(contributions.context.entity)}:${
            action.entryPointId
          }`}
          contributionId={action.entryPointId}
        >
          <PortalContributionAction
            action={action}
            context={contributions.context}
            eligibleTabs={contributions.eligibleTabs}
            onSelect={id => {
              contributions.onSelect(id);
              onClose?.();
            }}
            presentation="menu-item"
            onSubjectRemoved={() => {
              onClose?.();
              onSubjectRemoved?.();
            }}
          />
        </ErrorBoundary>
      ))}
    </>
  );
}

/** Standalone menu for surfaces that do not own additional local actions. */
export function NativeEntityActionMenu({
  contributions,
  onSubjectRemoved,
}: ActionItemsProps) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const actions = useAvailableContributionActions(contributions.actions);
  if (!actions.length) return null;
  return (
    <>
      <Button
        variant="outlined"
        color="primary"
        endIcon={<ArrowDropDownIcon />}
        onClick={event => setAnchor(event.currentTarget)}
      >
        Actions
      </Button>
      <Menu
        anchorEl={anchor}
        getContentAnchorEl={null}
        anchorOrigin={{ horizontal: 'right', vertical: 'bottom' }}
        transformOrigin={{ horizontal: 'right', vertical: 'top' }}
        open={Boolean(anchor)}
        onClose={() => setAnchor(null)}
      >
        <NativeEntityActionItems
          contributions={contributions}
          onSubjectRemoved={onSubjectRemoved}
          onClose={() => setAnchor(null)}
        />
      </Menu>
    </>
  );
}
