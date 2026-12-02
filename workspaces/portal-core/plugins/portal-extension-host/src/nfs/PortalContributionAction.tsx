import type { ComponentProps } from 'react';
import { Button, ListItemIcon, MenuItem, Typography } from '@material-ui/core';
import { useApiHolder } from '@backstage/core-plugin-api';
import { useRouteRef } from '@backstage/frontend-plugin-api';
import { stringifyEntityRef } from '@backstage/catalog-model';
import {
  portalContributionsApiRef,
  type EntityWorkflowDescriptor,
} from '@ansible/portal-extension-api/alpha';
import { Link, useLocation } from 'react-router-dom';
import { PortalOperationAction } from './PortalOperationAction';
import { resolveEntityContribution } from './useEligibleContributions';

type Props = ComponentProps<typeof PortalOperationAction>;

/** Dispatch only validated, owner-matched launch types. No arbitrary URL or callback contract. */
export function PortalContributionAction(props: Props) {
  const provider = useApiHolder().get(portalContributionsApiRef);
  const { entry } = resolveEntityContribution(props.action);
  if (entry?.launches.type === 'operation')
    return <PortalOperationAction {...props} />;
  const launch = entry?.launches;
  if (launch?.type !== 'workflow') return null;
  const workflow = provider?.entityWorkflows?.find(
    item =>
      item.workflowId === launch.workflowId &&
      item.ownerPlugin === props.action.manifest.id,
  );
  return workflow ? <WorkflowAction {...props} workflow={workflow} /> : null;
}

function WorkflowAction({
  action,
  context,
  presentation,
  workflow,
}: Props & { workflow: EntityWorkflowDescriptor }) {
  const route = useRouteRef(workflow.routeRef);
  const Icon = 'icon' in action ? action.icon : undefined;
  const location = useLocation();
  const { entry } = resolveEntityContribution(action);
  if (!route || !entry) return null;
  const destination = route({ entityRef: stringifyEntityRef(context.entity) });
  const query = new URLSearchParams({
    returnTo: `${location.pathname}${location.search}${location.hash}`,
  });
  const to = `${destination}?${query}`;
  return presentation === 'menu-item' ? (
    <MenuItem component={Link} to={to}>
      {Icon && (
        <ListItemIcon style={{ minWidth: 36 }}>
          <Icon fontSize="small" />
        </ListItemIcon>
      )}
      <Typography variant="body2">{entry.label}</Typography>
    </MenuItem>
  ) : (
    <Button
      component={Link}
      role="link"
      to={to}
      variant="outlined"
      color="primary"
    >
      {entry.label}
    </Button>
  );
}
