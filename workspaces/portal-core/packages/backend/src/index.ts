/*
 * Hi!
 *
 * Note that this is an EXAMPLE Backstage backend. Please check the README.
 *
 * Happy hacking!
 */

import { createBackend } from '@backstage/backend-defaults';
import { catalogModuleCollectionEntityProvider } from '@ansible/plugin-automation-content-backend';

const backend = createBackend();
backend.add(import('@ansible/aap-backend'));

backend.add(import('@backstage/plugin-app-backend'));
backend.add(import('@backstage/plugin-proxy-backend'));
backend.add(import('@backstage/plugin-scaffolder-backend'));
backend.add(import('@ansible/scaffolder-backend-module-apme'));
backend.add(import('@backstage/plugin-scaffolder-backend-module-github'));
backend.add(import('@backstage/plugin-scaffolder-backend-module-gitlab'));
backend.add(import('@backstage/plugin-techdocs-backend'));

// auth plugin
backend.add(import('@backstage/plugin-auth-backend'));
backend.add(import('./authModuleGithubProvider'));
backend.add(
  import('@ansible/backstage-plugin-auth-backend-module-rhaap-provider'),
);
// backend.add(import('@backstage/plugin-auth-backend-module-github-provider'));
backend.add(import('@backstage/plugin-auth-backend-module-gitlab-provider'));
// See https://backstage.io/docs/backend-system/building-backends/migrating#the-auth-plugin
backend.add(import('@backstage/plugin-auth-backend-module-guest-provider'));
// See https://backstage.io/docs/auth/guest/provider

// catalog plugin
backend.add(import('@backstage/plugin-catalog-backend'));
backend.add(
  import('@backstage/plugin-catalog-backend-module-scaffolder-entity-model'),
);

// See https://backstage.io/docs/features/software-catalog/configuration#subscribing-to-catalog-errors
backend.add(import('@backstage/plugin-catalog-backend-module-logs'));

// RBAC supplies the policy; permission-backend still mounts the /api/permission routes (required by catalog).
backend.add(import('@backstage/plugin-permission-backend'));
backend.add(import('@backstage-community/plugin-rbac-backend'));

// search plugin
backend.add(import('@backstage/plugin-search-backend'));

// search engine
// See https://backstage.io/docs/features/search/search-engines
backend.add(import('@backstage/plugin-search-backend-module-pg'));

// search collators
backend.add(import('@backstage/plugin-search-backend-module-catalog'));
backend.add(import('@backstage/plugin-search-backend-module-techdocs'));

// kubernetes
backend.add(import('@backstage/plugin-kubernetes-backend'));

// signals plugin — real-time sync status push to frontend
backend.add(import('@backstage/plugin-signals-backend'));

backend.add(import('@ansible/backstage-plugin-catalog-backend-module-aap'));
backend.add(
  import(
    '@ansible/backstage-plugin-catalog-backend-module-rhaap-user-provisioner'
  ),
);
backend.add(import('@ansible/backstage-plugin-catalog-backend-module-apme'));
backend.add(import('@ansible/plugin-scaffolder-backend-module-aap'));
backend.add(import('@ansible/backstage-plugin-catalog-backend-module-content'));
backend.add(
  import('@ansible/plugin-scaffolder-backend-module-content-development'),
);

// Automation content — OCI registry content provider and content API
backend.add(
  import('@ansible/plugin-catalog-backend-module-automation-content'),
);
backend.add(import('@ansible/plugin-automation-content-backend'));

// Collection entity provider — discovers collections from OCI registries
backend.add(catalogModuleCollectionEntityProvider);

// Portal health aggregation — exposes GET /api/portal-health/status
backend.add(import('@ansible/portal-health-backend'));
backend.add(import('@ansible/portal-operations-backend/alpha'));

// Compliance — scanning, findings review, and selective remediation
backend.add(import('@ansible/plugin-compliance-backend'));

backend.start();
