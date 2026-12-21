import type {
  ServiceFactory,
  RootHttpRouterService,
} from '@backstage/backend-plugin-api';
import type { RootHttpRouterConfigureContext } from '@backstage/backend-defaults/rootHttpRouter';
import { rootHttpRouterServiceFactory } from '@backstage/backend-defaults/rootHttpRouter';
import { createPortalReadinessServiceFactory } from '@ansible/portal-plugin-node';
import { portalRootHealthServiceFactory } from '@ansible/portal-health-backend';

/** Portal host policy; feature-specific defaults do not belong in the SDK. */
export const portalReadinessServiceFactory =
  createPortalReadinessServiceFactory({
    defaultRequiredChecks: ['aap'],
  });

/** Disable anonymous built-in probes without replacing default middleware. */
export function configurePortalRootRouter({
  app,
  applyDefaults,
}: RootHttpRouterConfigureContext): void {
  app.use('/.backstage/health/v1', (_req, res) => {
    res.status(404).end();
  });
  applyDefaults();
}

export const portalRootHttpRouterServiceFactory: ServiceFactory<
  RootHttpRouterService,
  'root'
> = rootHttpRouterServiceFactory({
  configure: configurePortalRootRouter,
});

export { portalRootHealthServiceFactory };
