# Split catalog modules

The AAP catalog module synchronizes users, teams, organizations, and job templates.
The Content Management catalog module owns PAH collection, Git repository, and EE discovery.

## Installation

Install `@ansible/aap-backend` explicitly, then load the catalog modules you use.
For a host with AAP, content discovery, and JIT provisioning:

```ts
backend.add(import('@ansible/aap-backend'));
backend.add(
  import('@ansible/backstage-plugin-catalog-backend-module-aap/alpha'),
);
backend.add(import('@ansible/plugin-automation-content-backend'));
backend.add(import('@ansible/backstage-plugin-catalog-backend-module-content'));
backend.add(
  import(
    '@ansible/backstage-plugin-catalog-backend-module-rhaap-user-provisioner'
  ),
);
```

Hosts loading the Content Management catalog module must also load
`@ansible/plugin-automation-content-backend`, including catalog-only hosts.
Its `automation-content` backend registers the content permissions that the
Catalog routes authorize, so RBAC can discover and grant them. Install both
artifacts in the same rollout. Keep registration in `automation-content` to
avoid duplicate Catalog policy entries.

On RHDH hosts with an explicit `permission.rbac.pluginsWithPermission` list,
add `automation-content` alongside the existing entries. Loading the backend
alone does not add it to this RBAC discovery list. For a host that currently
lists only `catalog`, the updated list is:

```yaml
permission:
  rbac:
    pluginsWithPermission:
      - catalog
      - automation-content
```

Preserve any other plugin entries, existing policies and role bindings. Keep
`catalog` for its own permissions; Content Management permission names remain
unchanged and are discovered under `automation-content`.

Without JIT provisioning, use the AAP catalog package's default entry instead of
`/alpha`. Select one entry per artifact. Dynamic hosts must enable the same
service owners and select the AAP `/alpha` entry for JIT; embedding a library does
not register its service factory.

### Migrating from the retired catalog shim

Prerequisites: prepare compatible exports of the split modules, AAP backend,
and Automation Content backend.

1. Remove `@ansible/backstage-plugin-catalog-backend-module-rhaap` from dependencies
   and from source or dynamic host registration, including its `/alpha` entry.
2. Install the owners shown above in the same rollout, including
   `@ansible/plugin-automation-content-backend` alongside the content Catalog
   module so its permissions remain discoverable. Add `automation-content` to
   an explicit `permission.rbac.pluginsWithPermission` list while preserving its
   other entries, policies and role bindings. Keep the independent
   `catalog-backend-module-rhaap-user-provisioner` when using JIT provisioning.
3. Replace imports from the removed package: catalog providers, `createCatalogModule`
   and `createRouter` come from the AAP catalog package;
   `RhaapOrganizationResolver` comes from `@ansible/aap-node`. Its factory is
   installed by `@ansible/aap-backend`.
4. Custom callers of the AAP owner's `createRouter` must specify `slice`;
   there is no default. Pass `slice: 'aap'` for an AAP-only router. For a combined
   router, pass `slice: 'all'` and `statusSources`. Explicitly set
   `includeLegacyStatusRoute: true` on the chosen legacy URL owner. The module
   loader sets this option itself; public routers never infer ownership from
   registry presence. The retired wrapper's implicit combined-slice default no
   longer exists.
5. Prepare the complete target AAP configuration before the rollout, but do not
   remove settings from the running shim's `rhaap` root in advance. When selecting
   the `aap` root, include identity settings (`sync.orgsUsersTeams`, its schedule,
   `orgs`, and `multiOrgEnabled`) and every intended job-template environment
   from `rhaap`. Reconcile these with deliberate settings already under `aap`;
   do not overwrite those settings or assume environments merge automatically.
   An `aap` root containing only job-template settings while identity remains
   exclusively under `rhaap` is rejected by the split module at startup.
6. Apply the prepared configuration and artifact replacements together in the
   same deployment rollout. Keep matching legacy identity settings under `rhaap`
   while an old shim instance might still restart. Remove obsolete legacy settings
   only after the split deployment is verified and old instances are gone.
   Do not introduce a `catalog.providers.content` root into a configuration
   still used by an old shim; that loader rejects it. Keep configuration revisions
   paired with their matching artifacts during rollout and rollback.
   Alternatively, consolidate all intended AAP settings under `rhaap` and omit
   the `aap` root to keep using the legacy fallback.

Verify backend startup, AAP membership checks, catalog sync, and JIT sign-in after
rollout. The package removal does not remove the legacy `catalog.providers.rhaap`
configuration fallback. Existing status URLs remain supported as described below. Each owner selects its own
root (`aap` or `content`) when present; otherwise it uses `rhaap`. Roots are
selected, never merged, so migrate a complete owner section at a time.

### Removing unused showcase configuration keys

The retired schema accepted `ansible.rhaap.showCaseLocation.githubBranch`,
`githubUser`, and `githubEmail`, but the runtime did not read them. These unused
schema keys are removed with the shim. Delete them from your configuration; if
retaining the corresponding showcase settings, rename them to `gitBranch`,
`gitUser`, and `gitEmail`, respectively. These are the keys read by `aap-node`.
Strict schema validation rejects the removed spellings. No runtime aliases or
new showcase functionality are introduced.

### AAP, Create token

Plugin needs access to AAP. Create a token as admin user:

- AAP UI, top left corner, click username, User details
- Select tab Tokens, click Create token
- Required properties:
  - OAuth application: leave empty
  - Scope: read

Use token value as `AAP_TOKEN`

### RHDH

Fragment for `app-config.local.yaml`:

```yaml
catalog:
  providers:
    aap:
      development:
        orgs: Default
        sync:
          # Sync users, teams, and organizations
          orgsUsersTeams:
            schedule:
              frequency: { minutes: 60 }
              timeout: { minutes: 15 }
          # Sync job templates (optional)
          jobTemplates:
            enabled: true
            schedule:
              frequency: { minutes: 60 }
              timeout: { minutes: 15 }
ansible:
  rhaap:
    baseUrl: { $AAP_URL }
    token: { $AAP_TOKEN }
    checkSSL: false
```

## Features

This plugin provides the following synchronization capabilities:

### User, Team, and Organization Sync

- Synchronizes AAP users as Backstage `User` entities
- Synchronizes AAP teams as Backstage `Group` entities
- Synchronizes AAP organizations as Backstage `Group` entities
- Creates dynamic `aap-admins` group for superusers
- Maintains group membership relationships

For detailed configuration and usage of user, team, and organization synchronization, see the [Users, Teams, and Organizations Documentation](../features/users-teams-organizations.md).

### Job Template Sync

- Synchronizes AAP job templates as executable Backstage `Template` entities
- Supports job templates with surveys and dynamic form generation
- Enables direct job execution from Backstage interface
- Provides filtering by organization, labels, and survey status

For detailed configuration and usage of job template synchronization, see the [Job Template Documentation](../features/job-templates.md).

## Superuser REST routes (manual sync)

Manual sync requires a catalog superuser or a service principal whose subject
matches a configured `backend.auth.externalAccess[].options.subject` exactly.
If no subjects are configured, the catalog returns HTTP 403 for all service
principals. This applies to AAP and SCM sync triggers. Scheduled sync is unchanged.

For JWKS integrations, set `options.subject` on the `jwks` entry to the full
Backstage service subject. Use `external:<sub>` for the token's `sub` claim or
`external:<subjectPrefix>:<sub>` if you configure `options.subjectPrefix`.
For example, if `sub` is `sync` and `subjectPrefix` is `ci`, set
`options.subject` to `external:ci:sync`. When upgrading, add this setting to
existing JWKS integrations that trigger manual sync. A prefix alone does
not grant access.

Paths are relative to the catalog plugin base URL (for example, `/api/catalog`).

| Method | Path                                      | Purpose                                   |
| ------ | ----------------------------------------- | ----------------------------------------- |
| `POST` | `/ansible/sync/from-aap/orgs_users_teams` | Sync organizations, users, and teams      |
| `POST` | `/ansible/sync/from-aap/job_templates`    | Sync job templates into catalog templates |

### Sync status routes

These read-only routes require `catalogEntityReadPermission`, not superuser
status. Non-superusers with catalog-read permission can retrieve source names
and sync data. All paths are relative to the catalog service base URL.

| Method | Path                                | Purpose                                                                                                                                                                                                                                                             |
| ------ | ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET`  | `/ansible/sync/status`              | AAP status for AAP-only hosts; aggregated AAP and content status from registered sources, including contributor-only Content installations. Custom combined routers use registered status sources. Supports `aap_entities` and `ansible_contents` query parameters. |
| `GET`  | `/ansible/sync/status/aap`          | AAP-only sync status when an AAP provider is configured.                                                                                                                                                                                                            |
| `GET`  | `/ansible/sync/status/content`      | PAH/SCM content sync status.                                                                                                                                                                                                                                        |
| `GET`  | `/ansible/sync/status/self-service` | Placeholder only: always returns `syncInProgress: false` and `lastSyncStatus: 'idle'`. Does not report live EE activity and must not be used to monitor EE syncs.                                                                                                   |

AAP-only hosts can keep using `/ansible/sync/status?aap_entities=true`; the AAP
module also exposes `/ansible/sync/status/aap` when a provider is configured.
The legacy URL remains available and returns `{}` when no AAP providers or
content source are configured. With both split modules installed, the router
serving the legacy URL aggregates the registered AAP and content sources
regardless of router mount order. The AAP router reads the Content status source
directly, so this also works with the `content-contributor` profile, which does
not mount a legacy status route. Both paths retain the catalog-read permission
requirement; a registered but unavailable source returns an error.

The AAP module loader explicitly enables the legacy URL, preserving module-based
installations even with disabled providers. The public AAP router never mounts
that URL unless `includeLegacyStatusRoute: true` is set, regardless of registry
presence. Custom hosts therefore retain Content's legacy URL by default. The
dedicated AAP `/ansible/sync/status/aap` route remains available when an AAP
provider is configured. An AAP-only custom host
can explicitly set `includeLegacyStatusRoute: true`. A host with both routers
must select only one legacy URL owner. To aggregate both owners' status, pass a
shared registry and register the Content status source; both router mount orders
then return the same combined payload.

Portal UI clients try the legacy `/ansible/sync/status` route first, then fall
back to the matching per-module route on a 404 or malformed status payload.
Legacy-route 404s are cached per catalog base URL for the page lifetime so
subsequent polls and dialog opens skip that request. Reload the page after a
deployment change to discover the routes again. Other HTTP errors, including
permission failures, do not trigger fallback or populate the 404 cache.

**Migration:** Older releases used paths under `/aap/sync_*`. Those were replaced by the `/ansible/sync/from-aap/...` routes above. Update any custom automation or bookmarks accordingly. See the [project CHANGELOG](https://github.com/ansible/ansible-backstage-plugins/blob/main/CHANGELOG.md) for details.
