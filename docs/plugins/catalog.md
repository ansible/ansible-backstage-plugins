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
backend.add(import('@ansible/backstage-plugin-catalog-backend-module-content'));
backend.add(
  import(
    '@ansible/backstage-plugin-catalog-backend-module-rhaap-user-provisioner'
  ),
);
```

Without JIT provisioning, use the AAP catalog package's default entry instead of
`/alpha`. Select one entry per artifact. Dynamic hosts must enable the same
service owners and select the AAP `/alpha` entry for JIT; embedding a library does
not register its service factory.

### Migrating from the retired catalog shim

Prerequisites: prepare compatible exports of the split modules and AAP backend.

1. Remove `@ansible/backstage-plugin-catalog-backend-module-rhaap` from dependencies
   and from source or dynamic host registration, including its `/alpha` entry.
2. Install the owners shown above in the same rollout. Keep the independent
   `catalog-backend-module-rhaap-user-provisioner` when using JIT provisioning.
3. Replace imports from the removed package: catalog providers, `createCatalogModule`
   and `createRouter` come from the AAP catalog package;
   `RhaapOrganizationResolver` comes from `@ansible/aap-node`. Its factory is
   installed by `@ansible/aap-backend`.
4. Custom callers of the AAP owner's `createRouter` must specify `slice`;
   there is no default. Pass `slice: 'aap'` for an AAP-only router. For a combined
   router, pass `slice: 'all'` and `statusSources`. The retired wrapper's implicit
   combined-slice default no longer exists.
5. Check for a mixed-root configuration before replacing the artifact. If
   `catalog.providers.aap` contains only job-template settings while identity
   sync remains under `catalog.providers.rhaap`, the split AAP module rejects
   startup. Move the complete identity configuration (`sync.orgsUsersTeams`, its
   schedule, `orgs`, and `multiOrgEnabled`) into the `aap` root, preserving the
   job-template settings already there. Alternatively, consolidate the intended
   AAP settings under `rhaap` and remove the `aap` root to use the legacy fallback.

Verify backend startup, AAP membership checks, catalog sync, and JIT sign-in after
rollout. The package removal does not remove the legacy `catalog.providers.rhaap`
configuration fallback or change HTTP route paths. Each owner selects its own
root (`aap` or `content`) when present; otherwise it uses `rhaap`. Roots are
selected, never merged, so migrate a complete owner section at a time.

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

The catalog backend module exposes HTTP routes on the **catalog** service (paths are relative to the catalog plugin base URL, for example `/api/catalog` in development). These **superuser-only** endpoints trigger on-demand sync from AAP:

| Method | Path                                      | Purpose                                   |
| ------ | ----------------------------------------- | ----------------------------------------- |
| `POST` | `/ansible/sync/from-aap/orgs_users_teams` | Sync organizations, users, and teams      |
| `POST` | `/ansible/sync/from-aap/job_templates`    | Sync job templates into catalog templates |

### Sync status routes

These read-only routes require `catalogEntityReadPermission`, not superuser
status. Non-superusers with catalog-read permission can retrieve source names
and sync data. All paths are relative to the catalog service base URL.

| Method | Path                                | Purpose                                                                                                                                                                             |
| ------ | ----------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET`  | `/ansible/sync/status`              | Content status in the content module; aggregate status in a custom combined router with registered status sources. Supports `aap_entities` and `ansible_contents` query parameters. |
| `GET`  | `/ansible/sync/status/aap`          | AAP-only sync status when an AAP provider is configured.                                                                                                                            |
| `GET`  | `/ansible/sync/status/content`      | PAH/SCM content sync status.                                                                                                                                                        |
| `GET`  | `/ansible/sync/status/self-service` | Placeholder only: always returns `syncInProgress: false` and `lastSyncStatus: 'idle'`. Does not report live EE activity and must not be used to monitor EE syncs.                   |

Portal UI clients try the legacy `/ansible/sync/status` route first, then fall
back to the matching per-module route on a 404 or malformed status payload.
Legacy-route 404s are cached per catalog base URL for the page lifetime so
subsequent polls and dialog opens skip that request. Reload the page after a
deployment change to discover the routes again. Other HTTP errors, including
permission failures, do not trigger fallback or populate the 404 cache.

**Migration:** Older releases used paths under `/aap/sync_*`. Those were replaced by the `/ansible/sync/from-aap/...` routes above. Update any custom automation or bookmarks accordingly. See the [project CHANGELOG](https://github.com/ansible/ansible-backstage-plugins/blob/main/CHANGELOG.md) for details.
