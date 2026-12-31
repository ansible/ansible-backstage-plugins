# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html)
where versioned packages apply.

## [Unreleased]

### Added

- **SDK alpha.2 release preparation** includes the optional `@ansible/portal-scaffolder-module` in the coordinated eleven-package preview. Hosts can install its native Scaffolder validation module directly, while contributor plugins continue using shared SDK contracts. Releases advance `next` only. The publisher verifies registry archive integrity and supports explicitly accepting the new module's exact reviewed first-publication archive without republishing it. See the [release procedure](scripts/sdk-package-validation/PUBLISHING.md#preparing-010-alpha2) for bootstrap and alpha.1 migration requirements.

- **Backend SDK catalog provider contributions** add a dependency-injected
  provider registry and generic entity mutation contracts. Providers retain
  domain validation, catalog connectivity and durable locks. Consumers retain
  authorization. Mutation scopes require a provider-owned lease assertion,
  snapshot submitted entities and preserve rejected callback failures.
  No feature-specific provider is installed or migrated.

- **SDK relative time** adds the neutral `formatTimeAgo()` utility. Timestamp consumers no longer strip synchronization wording, and portal-scaffolder keeps its sync labels in a local wrapper. The existing SDK `formatRelativeTime()` remains available as a deprecated compatibility export with unchanged output.

- **SDK page header** adds `PageHeader` with a title, optional description/help, and consumer-owned actions. It requires no sync configuration or authentication APIs. Portal-scaffolder uses a local `CatalogSyncHeader` to retain existing sync controls, permission checks, progress, and timestamps. The SDK's `PageHeaderSection` and its props remain available as deprecated compatibility exports.

- **SDK empty-state view** adds `EmptyStateView` with consumer-owned text, optional decorative icon, and actions, without catalog or auth requirements. Portal-scaffolder keeps collection guidance and sync behavior in a local wrapper, while missing repositories show repository-specific guidance. Existing SDK `EmptyState` and props remain as deprecated compatibility exports.

- **Portal profile contributions** support owned-page navigation and lazy UI actions through `AppProfileMenuItemBlueprint`, explicit authentication/permission gates, and shared source/RHDH rendering. AAP owns its opt-in `app-profile-menu-item:app/aap-logout` declaration; `portal-rhdh` does not depend on AAP or need per-plugin menu changes. AAP OAuth transport handling is unchanged.

- **Portal development harness** supports optional full/scaffolder/core source-app composition and explicit additional workspace frontend discovery. Local RHDH development uses matching export/install selections and isolated installation roots; these conveniences do not introduce production profiles or npm publication requirements. The source header has no Create shortcut.

- **Automation content registry endpoint validation** (AAP-96689): configured OCI registry URLs under `catalog.providers.automationContent.registries` are validated at backend startup — they must be absolute `http`/`https` URLs with no embedded credentials, query, or fragment, and are normalized to canonical form. A malformed endpoint now fails startup with an error naming the registry (a _missing_ `url` already did). `POST /automation-content/config/validate` enforces the same rule as the loader, so a preflight-approved registry URL can no longer prevent startup; it also reports non-object registry entries and non-string URLs as validation errors instead of crashing. The SSRF refusal branches in the OCI client (non-HTTP(S) auth realms, plaintext realms for HTTPS registries, and pagination `Link` targets pointing away from the configured registry) are now covered by tests, and the origin check now authorizes the **parsed** target of any Link form — including hostname-suffixed and scheme-relative links, which previously concatenated onto the configured host and could redirect credential-bearing requests to an attacker-controlled origin.

- **Portal landing route** supports `portal.landingPage` for an exact installed NFS page path. Without an override, `/` opens Templates only when installed; invalid or unavailable destinations show a neutral host fallback. Destination permission checks remain unchanged.

- **Portal NFS** native composition for self-service pages and third-party tabs, cards, actions, catalog extensions, and scaffolder fields, with configurable sidebar links and groups.

- Scaffolder **payload normalization** (`rhaapActionPayloadUtils`, `parseAapActionValues`) so `rhaap:*` actions receive consistent shapes for launch and resource-creation flows, with expanded unit tests.
- **Survey → JSON Schema** improvements for catalog-generated job templates: multiselect / multiple-choice **choices** normalized to string arrays; multiselect **defaults** normalized (including newline-separated strings); safer **Nunjucks** parameter references for variable names that are not simple identifiers (`parameters[...]`, `secrets[...]`).
- Self-service **Create Task** flow: clearer **review** display for nested objects; **sessionStorage** may retain bounded **`data:`** URLs across OAuth redirect so typical file uploads are not cleared (very large payloads may still be dropped to respect storage limits; **`blob:`** URLs remain cleared on reload).

### Changed

- **Retired combined catalog module:** remove
  `@ansible/backstage-plugin-catalog-backend-module-rhaap` and its subpath exports.
  Install the split AAP and Content Management catalog modules with explicit
  `@ansible/aap-backend` services. JIT deployments retain the separate
  user-provisioner module and select the AAP catalog `/alpha` entry. Legacy
  configuration fallback and HTTP paths remain supported, including the legacy
  AAP-only status URL. Unused showcase schema keys `githubBranch`, `githubUser`,
  and `githubEmail` are removed; delete them or use the runtime's `gitBranch`,
  `gitUser`, and `gitEmail` spellings. See the
  [catalog migration guide](docs/plugins/catalog.md#migrating-from-the-retired-catalog-shim).

- **Content development workspace** renames `workspaces/portal-scaffolder` to `workspaces/content-development` and its workspace manifest to `@ansible/content-development-workspace`, with matching configuration, CI, lockfile, ownership, and documentation paths. Plugin directories, package names, and runtime identifiers remain unchanged.

- **Portal capability placement** no longer requires `experienceId` or a fixed host experience taxonomy. The host selects supported surfaces using contribution attachments and applicability. Removed experience constants/types and the `availableExperiences` renderer prop, without adding recommendation metadata. Existing serialized experience fields are ignored, while source consumers must remove the obsolete fields/imports/props and rebuild with the updated SDK. Permission, entitlement, ownership and configuration checks remain independent.

- **Backend authentication configuration** removes deprecated `backend.auth.keys` and its unused `BACKEND_SECRET` setup. Plugin-to-plugin authentication uses Backstage's built-in auth services. Existing local overrides must also remove `backend.auth.keys`; external caller credentials remain configured separately under `backend.auth.externalAccess`.

- **Content management workspace** moves `workspaces/content` to `workspaces/content-management`. Workspace discovery, TypeScript includes, code ownership, Sonar analysis and OpenAPI drift checks use the new directory. Package names, plugin IDs, configuration keys and application routes are unchanged.

- **Automation content custom transports:** injected `FetchLike` implementations
  now receive `redirect: 'manual'` and must return redirect responses without
  following them. Update wrappers that automatically follow redirects to forward
  this option to the underlying transport. `OCIClient` checks each redirect's
  scheme and removes Authorization headers when crossing origins; redirects
  followed inside a custom transport bypass those checks.
- **Portal global header** removes the Create shortcut from both native and legacy source-app composition. Profile-menu access and logout remain available. No global Create-contribution API is introduced.

- **Portal native fields** attach to the shared contribution provider instead of requiring portal-scaffolder's templates-page input. Optional templates adapters consume validated declarations; without a consumer, widget loaders do not run.

- **Portal SDK documentation** defines the proposed internal developer-preview contract, supported native launch combinations, backend responsibilities and exclusions, coordinated compatibility/migration policy, and fresh-clone workspace onboarding acceptance. Teams use this monorepo with `workspace:^` SDK dependencies; npm publication and external repositories are not preview requirements. This clarification does not announce published artifacts, joint contract sign-off, or new runtime guarantees.

- **Portal NFS** removes the experimental duplicate `/portal/catalog`, `/portal/entity/...`, and `/portal/start` UI; existing `/self-service/*` pages remain the user-facing destinations.

- **Catalog backend HTTP routes** (superuser manual sync triggers on the catalog plugin router):
  - **Removed:** `GET .../aap/sync_orgs_users_teams`, `GET .../aap/sync_job_templates`
  - **Use instead:** `POST .../ansible/sync/from-aap/orgs_users_teams`, `POST .../ansible/sync/from-aap/job_templates`
    The bundled self-service client was updated; custom scripts or integrations must use POST with the new paths.
- **Create Task** final submit passes the AAP OAuth token **only** in scaffolder **`secrets`** as **`aapToken`**. It is no longer duplicated into template **`values.token`**. Templates should pass the token into actions explicitly, e.g. `token: ${{ secrets.aapToken }}` on `rhaap:*` steps (aligned with the `AAPTokenField` pattern).
- **Loose scaffolder `values` schema:** a single exported **`launchJobTemplateValuesLooseSchema`** is shared across all `rhaap:*` actions (the former duplicate export name was removed).
- **Launch credential normalization:** `credential_type` is only set when the type can be resolved from the credential or its `summary_fields`; it is no longer defaulted to `0`, avoiding spurious duplicate-type detection when metadata is missing.

### Fixed

- **AAP catalog sync** propagates identity and job-template fetch failures to the scheduler instead of returning a successful task result. Failed runs retain existing catalog entities and the last successful sync time, and record one failure notification.

- **Portal readiness and API authentication** keeps Backstage's standard anonymous `/.backstage/health/v1/liveness` and `readiness` endpoints and adds host-configurable dependency checks through the readiness SDK. The native host requires AAP for readiness by default; outages or invalid service credentials return 503. Existing probe paths need no changes, but readiness timeouts must exceed the dependency deadline. Legacy Automation Content and Compliance `/health` APIs now require Backstage user/service credentials. Existing RBAC checks and Backstage-managed authentication protocol exceptions remain. SDK contributor, host integration and Kubernetes guidance are in `docs/plugins/portal-readiness.md` and `docs/plugins/portal-health-backend.md`.

- **Job template catalog sync** requests `/api/controller/v2/job_templates/` with a trailing slash. AAP redirects the slash-less list URL with 301, and that redirect returns 503 once the organization filter query is large (reproduced at 137 organizations, about 6 KB). The slash-terminated URL returns 200 for the same filter. There is no configuration workaround; other job-template list calls already used the slash.

- **AAP logout** shares one source/RHDH handler that waits for Portal identity sign-out, then uses AAP's OIDC end-session endpoint and the OAuth application's registered Post Logout Redirect URI to return to Portal sign-in after AAP confirmation. The public client ID and browser host are exposed through the auth module's frontend schema, while client secrets stay backend-only. Requires an AAP deployment advertising `/o/logout/`. Deployments configured only with `ansible.rhaap.baseUrl` must also set `auth.providers.rhaap.<environment>.clientId` and `app.baseUrl` as described in the upgrade notes. This does not bypass redirect validation or fix token-revocation transport errors.

- **Portal backend authorization** resolves trusted AAP memberships consistently across operation and registration transports, enforces declared entitlements server-side, and authorizes APME interactive workflows before gateway forwarding or SCM credential resolution. Any granted membership enables shared capabilities, subject to RBAC. Git repositories no longer require AAP ownership annotations or catalog namespace mappings; new manual entries use `default`, without rewriting existing records.

- **AAP identity and membership** aligns flag-controlled ID-based identities across authentication, scheduled catalog sync, and the extracted user provisioner; keeps direct organization membership separate from team membership and deduplicates catalog keys before mutation.

- **Frontend SDK context** reads authenticated backend memberships instead of deriving organization from the user namespace or falling back to `default`.

- **Workspace CI coverage** includes plugin source paths across all four workspaces and rejects empty filtered reports; Sonar source/test roots and generated-artifact exclusions now match the workspace layout.

- **Portal NFS app** restores distinct self-service sidebar icons, native RBAC and Settings pages, and the source development app's global header and account/logout controls.

- **AAP resource picker** (self-service): selection handling and typing for single vs multi-select resource lists.
- Various **Sonar** / quality findings in catalog survey generation and UI components.

### Upgrade notes

1. **Automation content custom transport authors:** forward `TransportInit`,
   including `redirect: 'manual'`, and return the original redirect status and
   Location header to `OCIClient`. Remove automatic redirect loops from injected
   `FetchLike` adapters. The client now owns redirect following and applies its
   transport and credential policy to each hop.
1. **AAP browser logout:** set `auth.providers.rhaap.<environment>.clientId` and `app.baseUrl`, using `auth.environment` to select the provider environment (default `development`). Set `auth.providers.rhaap.<environment>.host` or retain `ansible.rhaap.baseUrl` as the host fallback. Register the serialized value of `app.baseUrl` (`new URL(appBaseUrl).href`) in the matching OAuth application's Post Logout Redirect URIs. For example, `http://localhost:3000` serializes to `http://localhost:3000/`, and the registered URI must include that trailing slash. A host without the required client ID or valid Portal URL reports a configuration error and clears Portal auth without ending the AAP browser session.

1. **Native field contributors and templates hosts:** rebuild/re-export the shared SDK, Portal host, templates adapter, and contributors together. Remove explicit field attachment overrides to `page:portal-scaffolder/templates`; the Blueprint now attaches to `api:portal/contributions`, input `scaffolderFields`. Keep field names, manifests, template values, UI schemas, and validators unchanged. Custom templates composition tests must install the Portal contribution provider. Existing routes are unchanged; no legacy registration fallback is added.

1. **Backend SDK consumers:** inject `portalActiveOrganizationServiceRef` into identity middleware and use operation `requiredEntitlements` for server-side gates. `organizationId` is optional; multi-membership contexts carry `organizationIds`. Default organization-specific operations require one validated organization. Use `organizationScope: 'shared'` only for shared-resource operations. APME scanning requires a registered `apme.scanning` grant for any trusted membership as well as RBAC; registration/removal do not require scanning entitlement. Remove obsolete `portal.organization.catalogMappings`; `ansible.io/portal-organization` is no longer an AAP ownership boundary. Existing records are not rewritten.

1. **AAP deployments:** `multiOrgEnabled: true` uses stable AAP ID-based entity names, including `user:default/aap-user-<id>`, consistently across sign-in and provisioning. With the flag off, legacy usernames remain supported. Synchronize the catalog and sign in again when changing identity mode. Entitlement grants use canonical lowercase configured AAP organization names, not catalog namespaces or SCM owners.

1. **Frontend SDK consumers:** `usePortalContext` requires authenticated access to the host context endpoint. Handle `loading`, `error`, an optional `organizationId`, and multiple `organizationIds`; do not pass browser context as backend authorization authority.

1. **Experimental NFS callers:** replace links to the removed duplicate `/portal/*` UI with the corresponding `/self-service/*` pages. Removed routes do not silently redirect. With no `portal.landingPage` override, `/` opens Templates only when `/create` is installed; otherwise it displays the host fallback. Until Templates mounts at `/create`, set `portal.landingPage` to the installed path (often `/self-service`). If NFS configuration moves the Templates page, set the override to its effective path. This does not complete content extraction or optional deployment composition.

1. **Custom callers** of catalog sync GET endpoints: update URLs as listed above.
1. **Template authors:** ensure `rhaap:launch-job-template` (and other `rhaap:*` actions that require `token`) use **`secrets.aapToken`** (or your chosen secret key) in the template YAML, not `parameters.token`, if you relied on values carrying the token.
