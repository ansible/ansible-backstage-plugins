import {
  createServiceFactory,
  createServiceRef,
} from '@backstage/backend-plugin-api';
import {
  portalActiveOrganizationServiceRef,
  type ActiveOrganizationResolver,
} from '@ansible/portal-plugin-node';

// Resolve the existing public service ID without its optional SDK default.
// Host-resolver mode must require an explicitly installed membership factory,
// even when portal.organization.id would let the generic fallback return a value.
const requiredHostResolverRef = createServiceRef<ActiveOrganizationResolver>({
  id: portalActiveOrganizationServiceRef.id,
  scope: 'root',
});

// Root services initialize after all feature loaders register their factories.
// This guard therefore checks the final composition in either loader order,
// including hosts where no feature has requested organization resolution yet.
export const requireHostOrganizationResolver = createServiceFactory({
  service: createServiceRef<ActiveOrganizationResolver>({
    id: 'aap.host-organization-resolver',
    scope: 'root',
  }),
  initialization: 'always',
  deps: { organizations: requiredHostResolverRef },
  factory: ({ organizations }) => organizations,
});
