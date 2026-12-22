---
render_macros: false
---

# Portal SDK — Developer Quickstart

> **Legacy compatibility example:** The registration helpers below describe the
> legacy registry path, not the default NFS integration. For native declarations
> and current contribution contracts, use [Portal NFS composition](portal-sdk-nfs-composition.md).

> Build your first portal plugin in 30 minutes.

This guide walks you through creating a frontend plugin that contributes a custom tab to the Git Repository detail page, backed by a Node.js backend plugin that reports health and emits audit events.

## Prerequisites

- Familiarity with Backstage plugin development
- Node.js 20 or 22
- Yarn 4 (`corepack enable && corepack prepare yarn@4.9.2 --activate`)
- A running Backstage instance (or this monorepo's dev server: `yarn start`)

## 1. Understand the plugin model

A portal plugin consists of up to three parts:

```
my-plugin/
├── plugins/my-plugin/          # Frontend — React components, contribution registration
├── plugins/my-plugin-backend/  # Backend — Express routes, health, audit events
└── plugins/my-plugin-common/   # Optional — shared types
```

The frontend plugin **registers contributions** with the host at load time. The host **renders** those contributions inside experience slots with error isolation and theme injection.

The key packages:

| Package                          | Your plugin depends on it for                                  |
| -------------------------------- | -------------------------------------------------------------- |
| `@ansible/portal-extension-api`  | Registering tabs, cards, manifests                             |
| `@ansible/portal-plugin-sdk`     | Shared UI components, `usePortalContext`, `useIsSuperuser`     |
| `@ansible/portal-plugin-node`    | Identity middleware, health, audit events                      |
| `@ansible/portal-extension-host` | (Host only) Rendering contributions — you don't depend on this |

## 2. Create the frontend plugin

### 2a. Package setup

In `workspaces/my-plugin/plugins/my-plugin/package.json`:

```json
{
  "name": "@ansible/my-plugin",
  "version": "0.1.0",
  "backstage": { "role": "frontend-plugin" },
  "peerDependencies": {
    "react": "^18.3.0",
    "@material-ui/core": "^4.0.0",
    "@backstage/core-plugin-api": "*"
  },
  "dependencies": {
    "@ansible/portal-extension-api": "workspace:^",
    "@ansible/portal-plugin-sdk": "workspace:^"
  },
  "devDependencies": {
    "react": "^18.3.0",
    "@backstage/core-plugin-api": "^1.9.0"
  }
}
```

### 2b. Write a contributed tab component

```tsx
// src/components/TrustSignalsTab/TrustSignalsTab.tsx
import React from 'react';
import { usePortalContext } from '@ansible/portal-plugin-sdk';
import { SkeletonLoader, EmptyState } from '@ansible/portal-plugin-sdk';
import type { ActionContext } from '@ansible/portal-extension-api';

// This component receives the catalog entity for the current detail page.
export function TrustSignalsTab({ entity }: ActionContext) {
  const { organizationIds, loading, error } = usePortalContext();

  if (loading) return <SkeletonLoader count={3} />;
  if (error) return <p>Organization context is unavailable.</p>;

  // Use CSS custom properties injected by ContributionWrapper (no MUI import needed):
  return (
    <div style={{ padding: '16px' }}>
      <h3 style={{ color: 'var(--portal-color-primary)' }}>
        Trust Signals for {entity.metadata.name}
      </h3>
      <p style={{ color: 'var(--portal-color-text-secondary)' }}>
        Organizations: {organizationIds.join(', ')}
      </p>
      {/* your content */}
    </div>
  );
}
```

### 2c. Write your manifest

```ts
// src/manifest.ts
import type { PluginManifest } from '@ansible/portal-extension-api';
import { CONTENT_TYPES } from '@ansible/portal-extension-api';

export const myPluginManifest: PluginManifest = {
  id: 'my-plugin',
  version: '1.0.0',
  apiVersion: '0.1.0',
  capabilities: [
    {
      id: 'my-plugin.trust-signals',
      ownerPlugin: 'my-plugin',
      displayName: 'Trust Signals',
      description: 'Supply chain trust scores for Ansible content.',
      minimumHostApiVersion: '0.1.0',
      appliesToContentTypes: [CONTENT_TYPES.PLAYBOOK_REPOSITORY],
      entryPoints: [
        {
          id: 'my-plugin.trust-signals.tab',
          kind: 'entity-tab',
          surface: 'entity-page',
          appliesToContentTypes: [CONTENT_TYPES.PLAYBOOK_REPOSITORY],
          launches: {
            type: 'slot',
            targetSlot: 'entity.detail.tabs',
          },
          label: 'Trust Signals',
        },
      ],
    },
  ],
  entitlements: [],
};
```

### 2d. Register in the dynamic entry point

```ts
// src/dynamic/index.ts
import {
  registerManifest,
  registerGitRepoDetailTab,
} from '@ansible/portal-extension-api';
import { myPluginManifest } from '../manifest';
import { TrustSignalsTab } from '../components/TrustSignalsTab';

// Register the manifest (validated by the host at startup)
registerManifest(myPluginManifest);

// Register the tab contribution
registerGitRepoDetailTab({
  id: 'my-plugin.trust-signals',
  label: 'Trust Signals',
  component: TrustSignalsTab,
});
```

> **Why two calls?** The manifest describes the plugin's capabilities in a serializable format (used for validation, permission checks, and future features like feature flags). The `registerGitRepoDetailTab` call registers the actual React component. Both are needed.

## 3. Create the backend plugin

### 3a. Package setup

```json
{
  "name": "@ansible/my-plugin-backend",
  "backstage": { "role": "backend-plugin" },
  "dependencies": {
    "@ansible/portal-plugin-node": "workspace:^",
    "express": "^5.1.0"
  },
  "devDependencies": {
    "@types/express": "^5.0.3"
  }
}
```

### 3b. Create a factory for the injected plugin instance

```ts
// src/portalPlugin.ts
import {
  createPortalPlugin,
  type PortalHealth,
} from '@ansible/portal-plugin-node';

// Call once per backend initialization with the injected root-scoped service.
export function createMyPortalPlugin(health: PortalHealth) {
  return createPortalPlugin({ pluginId: 'my-plugin', health });
}
```

Create the instance inside `registerInit`, after `portalHealthServiceRef` has
been injected. Pass that same instance to the router; a module-global instance
without `health` reports to a separate fallback that the aggregator does not read.

### 3c. Create the router

```ts
// src/router.ts
import { Router } from 'express';
import type {
  HttpAuthService,
  UserInfoService,
  LoggerService,
} from '@backstage/backend-plugin-api';
import type {
  ActiveOrganizationResolver,
  PortalPlugin,
} from '@ansible/portal-plugin-node';

export function createRouter(options: {
  portalPlugin: PortalPlugin;
  httpAuth: HttpAuthService;
  userInfo: UserInfoService;
  logger: LoggerService;
  organizations: ActiveOrganizationResolver;
}): import('express').Router {
  const router = Router();
  const { portalPlugin } = options;

  // Attach req.portalContext to every authenticated request
  router.use(portalPlugin.createMiddleware(options));

  router.get('/trust-signals/:repoId', async (req, res) => {
    const { repoId } = req.params;
    const context = req.portalContext;
    if (!context) {
      res
        .status(401)
        .json({ error: 'Authenticated Portal context is required' });
      return;
    }
    const { organizationId } = context;
    if (!organizationId) {
      res
        .status(403)
        .json({ error: 'A single validated organization is required' });
      return;
    }

    // Apply resource RBAC before reading organization-specific plugin state.
    // fetchTrustSignals is your domain implementation, not an SDK export.
    const signals = await fetchTrustSignals({ organizationId, repoId });

    portalPlugin.emitAuditEvent({
      operationId: 'my-plugin.trust-signals.read',
      userId: context.userId,
      organizationId,
      outcome: 'SUCCESS',
    });

    res.json(signals);
  });

  return router;
}
```

### 3d. Create the Backstage backend plugin

```ts
// src/plugin.ts
import {
  createBackendPlugin,
  coreServices,
} from '@backstage/backend-plugin-api';
import { createRouter } from './router';
import { createMyPortalPlugin } from './portalPlugin';
import {
  portalActiveOrganizationServiceRef,
  portalHealthServiceRef,
} from '@ansible/portal-plugin-node';

export const myBackendPlugin = createBackendPlugin({
  pluginId: 'my-plugin',
  register(reg) {
    reg.registerInit({
      deps: {
        logger: coreServices.logger,
        httpAuth: coreServices.httpAuth,
        userInfo: coreServices.userInfo,
        httpRouter: coreServices.httpRouter,
        organizations: portalActiveOrganizationServiceRef,
        health: portalHealthServiceRef,
      },
      async init({
        logger,
        httpAuth,
        userInfo,
        httpRouter,
        organizations,
        health,
      }) {
        const portalPlugin = createMyPortalPlugin(health);
        // Report unknown while initializing
        portalPlugin.pushHealthStatus({
          state: 'UNKNOWN',
          message: 'Initializing...',
        });

        const router = createRouter({
          portalPlugin,
          httpAuth,
          userInfo,
          logger,
          organizations,
        });
        // Express 4/5 declaration variance at the Backstage router seam.
        httpRouter.use(
          router as unknown as Parameters<typeof httpRouter.use>[0],
        );

        // Signal ready after initialization is complete
        portalPlugin.pushHealthStatus({
          state: 'READY',
          message: 'Plugin healthy.',
        });
      },
    });
  },
});
```

## 4. Register in the host backend

```ts
// packages/backend/src/index.ts
backend.add(import('@ansible/my-plugin-backend'));
```

## 5. Verify

1. Start the dev server: `yarn start`
2. Navigate to any Git Repository catalog entity
3. The **Trust Signals** tab should appear in the tab bar
4. The host's `DynamicExtensionDiscovery` logs manifest validation to the browser console on startup

## Available extension points

| Experience                   | Surface | Registration helper              |
| ---------------------------- | ------- | -------------------------------- |
| Git repository detail        | Tab     | `registerGitRepoDetailTab`       |
| Git repository detail        | Card    | `registerGitRepoDetailCard`      |
| Git repository detail        | Action  | `registerGitRepoDetailAction`    |
| Git repository list          | Tab     | `registerGitRepoListTab`         |
| Git repository list          | Action  | `registerGitRepoListAction`      |
| Execution environment detail | Tab     | `registerEEDetailTab`            |
| Execution environment detail | Card    | `registerEEDetailCard`           |
| Execution environment detail | Action  | `registerEEDetailAction`         |
| Execution environment list   | Tab     | `registerEEListTab`              |
| Collection detail            | Tab     | `registerCollectionDetailTab`    |
| Collection detail            | Card    | `registerCollectionDetailCard`   |
| Collection detail            | Action  | `registerCollectionDetailAction` |
| Job template detail          | Card    | `registerTemplateDetailCard`     |

## Next steps

- **Design tokens** — `docs/next/portal-sdk-design-tokens.md` — CSS custom properties for theme-adaptive styling
- **RHDH dynamic plugin deployment** — `docs/next/portal-sdk-rhdh-dynamic-plugin.md`
- **`SettingsShell`** — `@ansible/portal-extension-host` README — add a settings form to your plugin
- **Health reporting** — `@ansible/portal-plugin-node` README — advanced health deduplication patterns
