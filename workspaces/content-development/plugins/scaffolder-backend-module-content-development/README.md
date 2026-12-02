# Scaffolder Backend Module: Content Development

This backend module provides Ansible content development and execution environment scaffolder actions.

## Required backend module

The execution environment lifecycle adapter discovers its catalog provider through the generic provider registry in `@ansible/portal-plugin-node`. Load `@ansible/backstage-plugin-catalog-backend-module-content` in the same backend deployment; its default loader retains PAH and Git catalog registration and contributes the EE provider.

Configure the provider ID in trusted backend configuration. Do not pass it through a scaffolder template:

```yaml
ansible:
  ee:
    catalogProviderId: content-management.execution-environments
```

The content-management provider owns EE entity validation, catalog connectivity, durable registration state, and mutation locking. This module keeps the permission-aware lifecycle adapter and passes the initiating caller's credentials through its locked mutations.

## Existing EE build endpoint

This package also owns the existing GitHub Actions/GitLab pipeline build endpoint.
Its default loader registers the build module with the catalog plugin, preserving
`POST /api/catalog/ansible/ee/build`. The catalog plugin supplies the URL namespace;
the implementation and build credentials belong to Content Development.
The EE catalog provider and its durable lock remain in Content Management.

The portal already installs this package's default loader, so its backend entry
point needs no extra installation. A catalog-only static host can install only
the build endpoint with the package's dedicated entry:

```ts
backend.add(
  import(
    '@ansible/plugin-scaffolder-backend-module-content-development/ee-build'
  ),
);
```

The dedicated entry installs only the build route. The host must register
`ansible.execution-environments.view` and allow it for callers who need to
build execution environments. The Content Management catalog module or the
Automation Content backend registers this permission when installed.

Use either the default loader or the dedicated entry, not both. A catalog-only
host that previously obtained the build route from the combined catalog must add
the Content Development module when upgrading its catalog artifact. Replace
that old artifact and enable the new build entry in the same deployment update,
before restart, so the route has exactly one owner.

The package's current RHDH dynamic installer returns its full default feature
loader, including the scaffolder actions, lifecycle adapter, and EE build
module. There is no build-only dynamic installer. A catalog-only RHDH deployment
can install this full dynamic plugin, or a custom static host can use the
`backend.add` entry above. Embedding this package as a library alone does not
install the module.

The request body, response shapes, user/service-token checks, external-subject
allowlist, catalog credentials, permission checks, Git host checks, workflow and
pipeline dispatch, and TLS behavior are preserved. The owner-local router and
helpers are exposed through `/ee-build` for explicit host composition and tests;
feature plugins must not import them across workspace boundaries.
