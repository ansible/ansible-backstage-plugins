# Scaffolder Backend Split — Implementation Guide

> **Architecture reference:** [Content Experience Architecture](https://github.com/ansible/ansible-rhdh-plugins/blob/portal-plugin-research/.sdlc/research/plugin-factory/Content%20Experience%20Architecture.md) (private repo — §2.2 covers workspace layout, §7.3–§7.4 covers backend boundary)
>
> **Scope:** Split the monolithic `scaffolder-backend-module-backstage-rhaap` by functional
> ownership. AAP actions belong to an AAP workspace plugin; actions tied to the creator CLI /
> ADT belong to a content-development workspace plugin. Autocomplete providers follow the
> system they query. Phase 1 PRs implement the final package ownership: AAP actions under AAP,
> creator and content actions plus EE lifecycle/provider packages under content-development.

---

## 1. Current State: What Lives in the Monolith Today

The scaffolder backend module today is a single package that registers AAP Controller actions, EE definition authoring actions, publish actions, template filters, and an autocomplete provider — all under one `moduleId: 'ansible'`. These concerns belong to different domains and should be independently deployable.

### 1.1 Repository layout (main branch)

```
workspaces/
├── aap/plugins/
│   ├── backstage-rhaap/                          # AAP frontend plugin
│   ├── backstage-rhaap-common/                   # AAP and shared backend contracts
│   ├── catalog-backend-module-rhaap/             # Catalog providers (PAH, git, AAP, EE)
│   ├── auth-backend-module-rhaap-provider/       # AAP auth
│   └── scaffolder-backend-module-backstage-rhaap/ # Monolithic scaffolder backend module
├── content-development/plugins/portal-scaffolder/ # Frontend plugin
└── portal-core/packages/backend/                 # Backend wiring
```

### 1.2 Module registration and backend wiring

`workspaces/aap/plugins/scaffolder-backend-module-backstage-rhaap/src/module.ts` — a single `createBackendModule({ pluginId: 'scaffolder', moduleId: 'ansible' })` that registers everything.

`workspaces/portal-core/packages/backend/src/index.ts` has one entry:

```ts
backend.add(
  import('@ansible/plugin-scaffolder-backend-module-backstage-rhaap'),
);
```

### 1.3 Config schema (single `config.d.ts`)

| Config path               | Belongs to                 |
| ------------------------- | -------------------------- |
| `ansible.rhaap`           | AAP module                 |
| `ansible.creatorService`  | Content-development module |
| `ansible.devSpaces`       | Content-development module |
| `catalog.providers.rhaap` | AAP module                 |

Backstage validates against the union of installed schemas — a mismatch is a startup failure.

### 1.4 String contract between autocomplete and EE definition

`autocomplete/utils.ts:formatSource()` emits display strings (`"Private Automation Hub / <repo>"`, `"<Provider> / <host> / <org> / <repo>"`) that `createEEDefinition.ts` parses back into structured data. The split puts a package boundary between producer and consumer. This format must be preserved as a tested contract.

---

## 2. Target State

Workspaces group packages by functional ownership; they do not map one-to-one to UI experiences. The target separates AAP integrations from content-development authoring functions so the portal can compose those capabilities into experiences independently:

```
workspaces/
├── aap/plugins/
│   ├── aap-common/  aap-node/  aap/  aap-backend/     # renamed from backstage-rhaap-*
│   ├── auth-backend-module-aap-provider/
│   ├── catalog-backend-module-aap/
│   └── scaffolder-backend-module-aap/                   # AAP actions + AAP autocomplete
│
└── content-development/plugins/
    ├── content-development-common/                      # Scaffolder-facing EE lifecycle contract and compatibility exports
    ├── portal-scaffolder-common/                         # shared scaffolder schemas, routes, and types
    └── scaffolder-backend-module-content-development/  # creator CLI / ADT actions + autocomplete

workspaces/content-management/plugins/
    └── catalog-backend-module-content/                  # PAH, Git, and EE catalog providers
```

**Workspace note.** The team distinguishes content management from content development and moves creator CLI / ADT authoring workflows into content development. “Scaffolder” remains the Backstage term for template creation; it does not define the workspace that owns every action. The backend module follows functional ownership, so creator-dependent actions live with content development. Whether manifests must declare an `experience` remains a separate open decision; this guide assumes no change to that requirement.

### Module identity

| Before                             | After                                                                                              |
| ---------------------------------- | -------------------------------------------------------------------------------------------------- |
| `moduleId: 'ansible'` (one module) | `moduleId: 'aap'` + `moduleId: 'content-development'` (two modules, same `pluginId: 'scaffolder'`) |

**Breaking migration.** Action IDs and template filter names remain stable, but the monolithic package is removed. Operators must load the AAP catalog and scaffolder modules, `@ansible/backstage-plugin-catalog-backend-module-content`, and the content-development scaffolder module. Migrate `aap-api-cloud` references to `aap-api` for AAP resources or `portal-catalog` for collections. No compatibility shim is retained.

---

## 3. What Moves, What Stays, and What Remains Transitional

### 3.1 Actions, filters, and autocomplete

| Action ID                            | File                              | Target module       |
| ------------------------------------ | --------------------------------- | ------------------- |
| `ansible:content:create`             | `actions/ansible.ts`              | content-development |
| `ansible:create:ee-definition`       | `actions/createEEDefinition.ts`   | content-development |
| `ansible:prepare:publish`            | `actions/prepareForPublish.ts`    | content-development |
| `rhaap:create-project`               | `actions/aapCreateProject.ts`     | aap                 |
| `rhaap:create-execution-environment` | `actions/aapCreateEEEnv.ts`       | aap                 |
| `rhaap:create-job-template`          | `actions/aapCreateJobTemplate.ts` | aap                 |
| `rhaap:launch-job-template`          | `actions/aapLaunchJobTemplate.ts` | aap                 |
| `rhaap:clean-up`                     | `actions/aapCleanUp.ts`           | aap                 |

**Template filters** → aap: `useCaseNameFilter`, `resourceFilter`, `multiResourceFilter`, `uuidFilter`

**Autocomplete providers** follow the data source: AAP Controller lookups use `id: 'aap-api'` in the AAP module; collection and other content/catalog lookups use `id: 'portal-catalog'` in the content-development module. Keep each provider implementation beside the backend that owns the queried system. Keep provider IDs and request/response types as explicit contracts for picker and template consumers; extract shared types only if a second package needs them.

### 3.2 `backstage-rhaap-common` dependency edge and config reads

The content-development scaffolder module uses the Scaffolder-facing EE lifecycle contract and collection autocomplete wire types from `@ansible/content-development-common`, plus generic SCM clients and the catalog-provider registry from `@ansible/portal-plugin-node`. `@ansible/content-development-common` retains compatibility exports for SCM consumers. As of this split, `@ansible/content-development-common`, `@ansible/plugin-scaffolder-backend-module-content-development`, and `@ansible/portal-scaffolder-common` have no direct `@ansible/backstage-rhaap-common` dependency; the frontend `@ansible/portal-scaffolder` plugin has also removed that dependency following the common-package retirement.

**Current ownership:** `@ansible/content-development-common` owns the Scaffolder-facing EE lifecycle service contract and ref. The content-development scaffolder module owns the lifecycle adapter. `@ansible/backstage-plugin-catalog-backend-module-content` owns the EE provider and its factory/registration alongside PAH and Git providers. The adapter discovers the provider through the generic registry in `@ansible/portal-plugin-node`; that SDK package contains no EE-specific contract or identifier. `@ansible/content-development-common` owns collection autocomplete wire types built from catalog entities; content-management will own discovery models in #1158.

`createEEDefinition.ts` is ~1240 lines containing PAH repo identifiers, SCM provider/host/org/repo parsing, galaxy server config, and semver-based collection merging. It depends on creator-service / ADT configuration and now lives in content development. Its remaining AAP/catalog configuration reads are transitional and should be extracted behind a content-side contract in a follow-up.

**Its config dependency is wider than `ansible.creatorService` + `ansible.devSpaces`.** The file also reads:

- `ansible.rhaap.baseUrl` — to build `galaxy_server` entries for the creator service payload
- `catalog.providers.rhaap.<envId>.sync.pahCollections.repositories` — PAH repository identifiers
- `catalog.providers.rhaap.<envId>.sync.ansibleGitContents.providers.<provider>` — SCM canonical-source resolution

These are AAP/catalog config keys, not content-development's own. The content-development action still reads them, so its `config.d.ts` declares these transitional read dependencies until the PAH/SCM resolution logic is extracted behind a content-side contract. §1.3's config table describes ownership, not every transitional read.

### 3.3 EE entity registration

PR #999 replaces the action's EE HTTP calls with lifecycle-service calls and removes the old registration and deletion routes. The lifecycle implementation uses a Scaffolder-facing service ref and the generic SDK catalog-provider registry:

- The catalog module registers `EEEntityProvider` with both the catalog processing extension point and `portalCatalogEntityProvidersServiceRef` under a host-configured provider ID.
- `eeEntityLifecycleServiceRef` is plugin-scoped. The content-development scaffolder module provides it through `EEEntityLifecycleAdapter`, which coordinates catalog permission checks, catalog operations, and the generic provider registry.

`createEEDefinition.ts` obtains initiator credentials once and passes them to both unregister and register operations. Registration requires catalog create permission; replacement also requires delete permission for the existing entity. Unregister requires delete permission. The adapter uses those credentials for catalog requests and skips provider-managed entity cleanup only after authorization. The action and adapter live in the content-development scaffolder module.

Implementation lives in `workspaces/content-development/plugins/content-development-common/src/EEEntityLifecycle.ts`, `workspaces/content-development/plugins/scaffolder-backend-module-content-development/src/eeEntityLifecycleAdapter.ts`, and `workspaces/content-management/plugins/catalog-backend-module-content/src/ee-provider/`.

**EE build route after PR #1169.** The registration and deletion routes remain
retired. Content Development's `content-development-ee-build` module owns
pipeline dispatch at the unchanged `POST /api/catalog/ansible/ee/build` URL;
the catalog path remains for compatibility. Catalog-only static hosts install
the package's `/ee-build` entry, or load its full default module. The Content
Management catalog module supplies the EE provider but does not dispatch builds.

The lifecycle adapter forwards the initiating user's credentials for catalog authorization. Service credentials are used only to detect an entity hidden from the caller before replacement, preserving the create/delete permission check for that caller.

### 3.4 Autocomplete providers follow the queried system

`handleAutocompleteRequest` currently branches on `resource === 'collections'` _before_ any Controller call — it queries the Backstage catalog via `getCollections()`, not AAP's Controller API. Portal's `CollectionsPicker` field currently reaches this branch through the same `aap-api-cloud` provider used by every other AAP resource.

The provider implementations belong beside the system they query:

- `scaffolder-backend-module-aap` registers `aap-api` for Controller-backed AAP resources.
- `scaffolder-backend-module-content-development` registers `portal-catalog` for `collections` and other content/catalog lookups used by creator workflows.
- `getCollections()` and `buildCollectionsFromCatalogEntities()` move with the content provider. They use auth, discovery, and logger, but do not call the Controller.
- `CollectionsPickerExtension.tsx` uses `portal-catalog`; AAP picker and template references use `aap-api`.

Keep provider registration and query implementation in the owning backend plugin. Keep picker UI in the workspace that owns the authoring workflow. Treat provider IDs and schemas as the API boundary; avoid making content development depend on AAP merely to access an autocomplete implementation.

CEA §7.5 still describes a longer-term option: a registered content operation with a declared schema and permission (e.g. `content.collections.list`), called through a typed client rather than a direct provider lookup. Keep that as a future architecture decision; the immediate split places the catalog-backed provider in content development and AAP-backed providers in AAP.

---

## 4. New Packages and Compatibility Package

### 4.1 `scaffolder-backend-module-aap`

Located at `workspaces/aap/plugins/scaffolder-backend-module-aap/`.

Package: `@ansible/plugin-scaffolder-backend-module-aap`.

- Actions: `rhaap:create-project`, `rhaap:create-execution-environment`, `rhaap:create-job-template`, `rhaap:launch-job-template`, `rhaap:clean-up`
- Autocomplete: `aap-api` for AAP resources
- Filters: `useCaseNameFilter`, `resourceFilter`, `multiResourceFilter`, `uuidFilter`
- Config: `ansible.rhaap`, `catalog.providers.rhaap`
- `moduleId: 'aap'`

### 4.2 `scaffolder-backend-module-content-development`

Located at `workspaces/content-development/plugins/scaffolder-backend-module-content-development/`.

Proposed package: `@ansible/plugin-scaffolder-backend-module-content-development`.

- Actions: `ansible:content:create`, `ansible:create:ee-definition`, `ansible:prepare:publish`
- Autocomplete: `portal-catalog` for collection and content/catalog lookups
- Config: `ansible.creatorService`, `ansible.devSpaces`
- `moduleId: 'content-development'` (`pluginId: 'scaffolder'`)

The target also includes `@ansible/content-development-common` for the creator client and Scaffolder-facing EE lifecycle service ref, plus `@ansible/backstage-plugin-catalog-backend-module-content` (`pluginId: 'catalog'`) for PAH, Git, and EE entity providers. The scaffolder module owns the lifecycle adapter and consumes the generic registry from `@ansible/portal-plugin-node`; there is no direct feature-workspace dependency between content-development and content-management.

### 4.3 Breaking package migration

`scaffolder-backend-module-backstage-rhaap` is removed as part of this migration. It is not retained as a compatibility shim. The Phase 1 PR series adds the AAP and content-development packages directly; no transitional portal-scaffolder backend package is retained. Consumers of the final split install the AAP catalog and scaffolder modules, `@ansible/backstage-plugin-catalog-backend-module-content`, and the content-development scaffolder module. Keep the old and replacement packages from registering the same actions or autocomplete provider at the same time.

---

## 5. Action Plan

### Phase 0 — Contract freeze

Capture a machine-readable inventory before changing anything.

| Item                                                                               | Status |
| ---------------------------------------------------------------------------------- | ------ |
| Register all `ansible:*` and `rhaap:*` action IDs                                  | ✅     |
| Register autocomplete resources (`collections`, `collection_sources`, …)           | ✅     |
| Document provider migration from `aap-api-cloud` to `aap-api` and `portal-catalog` | ✅     |
| Capture the picker↔action source-string format as an explicit contract (§1.4)     | ✅     |

### Phase 1 PR series — Final ownership split and EE lifecycle replacement (#992–#999)

The eight-PR sequence freezes contracts, adds and wires the AAP module, adds and wires the content-development actions and EE modules, and switches backend composition to the split modules. Phase 1 initially placed the EE provider in content-development; the Phase 2 rework moves that provider to the content-management catalog package. Creator-dependent actions, content autocomplete, and the EE lifecycle adapter remain in content-development.

| Item                                                                                                                 | Notes                                                                                                                                                                                                                                                                        |
| -------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Create `workspaces/aap/plugins/scaffolder-backend-module-aap/`                                                       | `aap*.ts`, autocomplete, filters, `ansibleService` deps. `moduleId: 'aap'`                                                                                                                                                                                                   |
| Content-development package: `workspaces/content-development/plugins/scaffolder-backend-module-content-development/` | Final package for creator actions, EE lifecycle, and `portal-catalog`.                                                                                                                                                                                                       |
| Split `config.d.ts` per module                                                                                       | AAP owns `ansible.rhaap` + `catalog.providers.rhaap`; content development owns `ansible.creatorService` + `ansible.devSpaces` and declares transitional AAP/catalog read dependencies — see §3.2                                                                             |
| Each module gets its own `src/dynamic/index.ts`                                                                      | One dynamic plugin installer per shippable module                                                                                                                                                                                                                            |
| Update backend wiring                                                                                                | Register the AAP catalog and scaffolder modules, `@ansible/backstage-plugin-catalog-backend-module-content`, and the content-development scaffolder module                                                                                                                   |
| Migrate autocomplete-provider references                                                                             | Use `aap-api` for AAP resources and `portal-catalog` for collections; both providers are registered by their owning workspace in Phase 1.                                                                                                                                    |
| Replace EE HTTP calls with lifecycle services                                                                        | PR #999 replaces the action's calls with lifecycle-service calls and removes the old registration/deletion routes. The lifecycle adapter uses caller credentials for authorization; service credentials are limited to hidden-entity detection during replacement. See §3.3. |
| Remove original package                                                                                              | No compatibility shim; release migration notes cover the required package, dynamic-plugin, and provider-reference changes                                                                                                                                                    |
| Split unit tests and shared `src/mock/` fixtures                                                                     | Shared fixtures duplicated or extracted to a test-util                                                                                                                                                                                                                       |

**Verification:** service and scaffolder tests cover authorization and cleanup; compose the content-management catalog provider and content-development scaffolder module in the dev app and run an EE template end-to-end.

### Phase 2 — Replace transitional AAP/catalog configuration reads

| Item                                          | Notes                                                                                                                                                                                             |
| --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Replace transitional AAP/catalog config reads | Move PAH repository and SCM canonical-source resolution behind a content-development contract so the scaffolder package no longer owns AAP provider configuration.                                |
| Validate config ownership                     | Keep `ansible.creatorService` and `ansible.devSpaces` under content development; remove transitional `ansible.rhaap` and `catalog.providers.rhaap` reads after the content-side API is available. |
| Preserve picker and EE behavior               | Retain the `portal-catalog` provider ID and EE source round-trip while switching to the content-side contract.                                                                                    |

### Phase 3 — Validate workspace boundaries and deployment

| Item                          | Notes                                                                                                                                                                                                                                                                                                                                                                                                                |
| ----------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Verify package boundaries     | `scripts/check-scaffolder-split-boundaries.test.mjs` fails if `@ansible/content-development-common`, `@ansible/plugin-scaffolder-backend-module-content-development`, or `@ansible/portal-scaffolder-common` gain a direct `@ansible/backstage-rhaap-common` dependency. The frontend `@ansible/portal-scaffolder` is checked for the same removed dependency.                                                       |
| Verify deployment composition | Portal backend `src/index.ts` loads the AAP catalog and scaffolder modules, `@ansible/backstage-plugin-catalog-backend-module-content`, and the content-development scaffolder module. `aapServiceRegistration.test.ts` covers joint registration of `aap-api` and `portal-catalog`. The boundary script asserts those imports. It does not run an EE template; that remains the manual dev-app check under Phase 1. |
| Verify dynamic exports        | The same script asserts each of those two modules embeds `@ansible/portal-plugin-node` once, and the content-development scaffolder export does not embed `@ansible/backstage-rhaap-common`.                                                                                                                                                                                                                         |
| Update operator guidance      | `docs/plugins/scaffolder-backend-split.md` lists the four modules, the `aap-api` / `portal-catalog` migration, and the single-install rule.                                                                                                                                                                                                                                                                          |

---

## 6. Key Constraints and Contracts

| Consumer         | Contract                                                                                                                                  | Provided by                        |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------- |
| Template authors | Action IDs and template filter names unchanged; autocomplete provider references migrate to `aap-api` or `portal-catalog`                 | Changelog entry and migration note |
| RHDH / operator  | AAP catalog and scaffolder modules, `@ansible/backstage-plugin-catalog-backend-module-content`, and content-development scaffolder module | Updated `dynamic-plugins.yaml`     |

**Semver:** internal packaging change — minor bump on affected packages as long as action IDs stay stable.

---

## 7. Post-Split Backend Surface

| Package                                                         | Registers                                                          | Owns                                                                 |
| --------------------------------------------------------------- | ------------------------------------------------------------------ | -------------------------------------------------------------------- |
| `@ansible/plugin-scaffolder-backend-module-aap`                 | `rhaap:*` actions, template filters, `aap-api`                     | AAP actions and AAP Controller autocomplete                          |
| `@ansible/content-development-common`                           | Creator client and Scaffolder-facing EE lifecycle service ref      | Content-development contracts shared by its backend modules          |
| `@ansible/backstage-plugin-catalog-backend-module-content`      | PAH, Git, and EE catalog providers; generic SDK registry entry     | Content-management-owned catalog integrations                        |
| `@ansible/plugin-scaffolder-backend-module-content-development` | Content actions, `portal-catalog`, plugin-scoped lifecycle adapter | Creator CLI / ADT actions, autocomplete, and authorized EE lifecycle |

---

## 8. Open Questions

| Question                                                                                                                          | Blocking          |
| --------------------------------------------------------------------------------------------------------------------------------- | ----------------- |
| Should plugin manifests require an `experience` field? This remains a separate decision; this guide does not propose removing it. | Separate decision |
| Which AAP/catalog reads in `createEEDefinition.ts` should become a content-side API? (§3.2)                                       | Phase 2           |

---

## Appendix A: Source File Map

| Concern               | Current path                                                                                                                               | Target                                                                                                                                                     |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Module registration   | `workspaces/aap/plugins/scaffolder-backend-module-backstage-rhaap/src/module.ts`                                                           | AAP catalog and scaffolder modules + content-management catalog module + content-development scaffolder module                                             |
| AAP actions           | `workspaces/aap/plugins/scaffolder-backend-module-backstage-rhaap/src/actions/aap*.ts`                                                     | `workspaces/aap/plugins/scaffolder-backend-module-aap/src/actions/`                                                                                        |
| EE definition action  | `workspaces/aap/plugins/scaffolder-backend-module-backstage-rhaap/src/actions/createEEDefinition.ts`                                       | `workspaces/content-development/plugins/scaffolder-backend-module-content-development/src/actions/`                                                        |
| Publish action        | `workspaces/aap/plugins/scaffolder-backend-module-backstage-rhaap/src/actions/prepareForPublish.ts`                                        | `workspaces/content-development/plugins/scaffolder-backend-module-content-development/src/actions/`                                                        |
| Content create action | `workspaces/aap/plugins/scaffolder-backend-module-backstage-rhaap/src/actions/ansible.ts`                                                  | `workspaces/content-development/plugins/scaffolder-backend-module-content-development/src/actions/`                                                        |
| Autocomplete          | `workspaces/aap/plugins/scaffolder-backend-module-backstage-rhaap/src/autocomplete/`                                                       | AAP lookups → AAP module; collection/content lookups → content-development module; preserve `aap-api` / `portal-catalog` IDs                               |
| Template filters      | `workspaces/aap/plugins/scaffolder-backend-module-backstage-rhaap/src/filters/`                                                            | `workspaces/aap/plugins/scaffolder-backend-module-aap/src/filters/`                                                                                        |
| AAP schemas           | `workspaces/aap/plugins/scaffolder-backend-module-backstage-rhaap/src/actions/schemas/rhaapAction*.ts`                                     | `workspaces/aap/plugins/scaffolder-backend-module-aap/src/actions/schemas/`                                                                                |
| EE definition schema  | `workspaces/aap/plugins/scaffolder-backend-module-backstage-rhaap/src/actions/schemas/rhaapActionSchemas.ts` (partial)                     | `workspaces/content-development/plugins/scaffolder-backend-module-content-development/src/actions/schemas/eeDefinitionSchema.ts`                           |
| Config                | `workspaces/aap/plugins/scaffolder-backend-module-backstage-rhaap/config.d.ts`                                                             | Split per module                                                                                                                                           |
| Backend wiring        | `workspaces/portal-core/packages/backend/src/index.ts`                                                                                     | Register the AAP catalog and scaffolder modules, `@ansible/backstage-plugin-catalog-backend-module-content`, and the content-development scaffolder module |
| EE lifecycle contract | `workspaces/aap/plugins/backstage-rhaap-common/src/EEEntityLifecycle.ts`                                                                   | `workspaces/content-development/plugins/content-development-common/src/EEEntityLifecycle.ts` (Scaffolder-facing adapter contract)                          |
| EE lifecycle adapter  | Phase 1 PR #999 intermediate path: `workspaces/portal-scaffolder/plugins/portal-scaffolder-backend-module/src/eeEntityLifecycleAdapter.ts` | `workspaces/content-development/plugins/scaffolder-backend-module-content-development/src/eeEntityLifecycleAdapter.ts`                                     |
| EE catalog provider   | `workspaces/aap/plugins/catalog-backend-module-rhaap/src/providers/EEEntityProvider.ts` and `src/eeEntityLifecycleService.ts`              | `workspaces/content-management/plugins/catalog-backend-module-content/src/ee-provider/`; register through catalog and generic SDK extension points         |
