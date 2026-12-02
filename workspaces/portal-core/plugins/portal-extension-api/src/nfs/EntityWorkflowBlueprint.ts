import {
  createExtensionBlueprint,
  createExtensionDataRef,
  type RouteRef,
} from '@backstage/frontend-plugin-api';
import { PORTAL_CONTRIBUTIONS_ATTACHMENT } from './contributions';

/** An interactive entity workflow, implemented by an installed contributor page. */
export interface EntityWorkflowDescriptor {
  workflowId: string;
  /** The host resolves this reference. Contributors do not supply launch URLs. */
  routeRef: RouteRef<{ entityRef: string }>;
  ownerPlugin: string;
}
export const entityWorkflowDataRef =
  createExtensionDataRef<EntityWorkflowDescriptor>().with({
    id: 'ansible.portal.entity-workflow.v1',
  });
export const EntityWorkflowBlueprint = createExtensionBlueprint({
  kind: 'entity-workflow',
  attachTo: { id: PORTAL_CONTRIBUTIONS_ATTACHMENT, input: 'entityWorkflows' },
  output: [entityWorkflowDataRef],
  factory(params: Omit<EntityWorkflowDescriptor, 'ownerPlugin'>, { node }) {
    return [
      entityWorkflowDataRef({ ...params, ownerPlugin: node.spec.plugin.id }),
    ];
  },
});
