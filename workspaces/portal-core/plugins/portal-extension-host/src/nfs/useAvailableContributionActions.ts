import { useApiHolder } from '@backstage/core-plugin-api';
import { routeResolutionApiRef } from '@backstage/frontend-plugin-api';
import { useLocation } from 'react-router-dom';
import {
  portalContributionsApiRef,
  type EntityActionDescriptor,
} from '@ansible/portal-extension-api/alpha';
import { resolveEntityContribution } from './useEligibleContributions';

/** Share launch availability between an action menu's trigger and its items. */
export function useAvailableContributionActions(
  actions: readonly EntityActionDescriptor[],
) {
  const holder = useApiHolder();
  const provider = holder.get(portalContributionsApiRef);
  const routes = holder.get(routeResolutionApiRef);
  const { pathname } = useLocation();
  return actions.filter(action => {
    const { entry } = resolveEntityContribution(action);
    if (entry?.launches.type === 'operation') return true;
    if (entry?.launches.type !== 'workflow') return false;
    const id = entry.launches.workflowId;
    const workflow = provider?.entityWorkflows?.find(
      item => item.workflowId === id && item.ownerPlugin === action.manifest.id,
    );
    return Boolean(
      workflow && routes?.resolve(workflow.routeRef, { sourcePath: pathname }),
    );
  });
}
