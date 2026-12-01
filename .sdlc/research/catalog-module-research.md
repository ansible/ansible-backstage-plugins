# Catalog Backend Module Research — Split Analysis

> **Architecture reference:** _Content Experience Architecture_ — §1.3 (canonical state), §2.2 (workspace layout), §2.3 (layer mapping), §2.5 (dependency rules), §7.3–§7.4 (provider boundaries), §7.7 (split constraints), §8 (delivery).
>
> **Scope:** Analyze the monolithic `catalog-backend-module-rhaap` and document the **Phase 0–3** catalog split (§5): contract inventory, module peel (Phase 1), URL compatibility and operator migration (Phase 2), and content-workspace independence (Phase 3). Preserves entity refs, supported operator URLs, and downstream consumers during migration; terminal owners follow the current Content Experience Architecture work packages.
>
> **Repo (`main`, Dec 2026):** Phase 1 is merged through stack [#1006](https://github.com/ansible/ansible-backstage-plugins/stack/1006). Catalog peel targets **`workspaces/content-management/`**; portal UI and scaffolder actions live in **`workspaces/content-development/`**. The retired `workspaces/portal-scaffolder/` tree is not on `main`.

This document distinguishes:

| Horizon                     | Meaning                                                                           |
| --------------------------- | --------------------------------------------------------------------------------- |
| **Phase 0**                 | Contract inventory — providers, routes, consumers, sync aggregation (§5)          |
| **Phase 1**                 | **Complete:** split deployable catalog modules merged through stack #1006         |
| **Phase 2**                 | URL compatibility, `dynamic-plugins.yaml` bundles, operator cutover from monolith |
| **Phase 3**                 | L2/L3 content service ownership; retire catalog-side PAH/Git providers            |
| **Terminal (architecture)** | Target packages and owning experiences per Content Experience Architecture §7.4   |

### Repo layout on `main`

`main` already hosts the **content-management** and **content-development** experiences. Phase 1 catalog peel work targets those workspaces (not the retired `workspaces/portal-scaffolder/` tree).

| Experience axis                                      | Workspace                         | Packages relevant to this split                                                                                      |
| ---------------------------------------------------- | --------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| AAP integration                                      | `workspaces/aap/`                 | `catalog-backend-module-aap`, `catalog-backend-module-rhaap` (deprecated shim), `backstage-rhaap-common/src/catalog` |
| Content management (catalog peel + L3 POC)           | `workspaces/content-management/`  | `catalog-backend-module-content`, `automation-content-*`, `catalog-backend-module-automation-content`                |
| Content development (portal UI + scaffolder actions) | `workspaces/content-development/` | `portal-scaffolder` (frontend), `scaffolder-backend-module-content-development`                                      |
| Portal shell                                         | `workspaces/portal-core/`         | Dev backend wiring                                                                                                   |

Terminal architecture names (e.g. `scaffolder-backend-module-self-service`, `workspaces/content/`) remain authoritative in Content Experience Architecture §7.4; §1.1 maps research wording to **current `main` paths**.

---

## 1. Goal

Before Phase 1, the catalog backend was a single package that registered entity providers for AAP identity, job templates, PAH collections, Git-hosted Ansible content, and execution environment **definitions** under one `moduleId: 'rhaap'`. Phase 1 split those concerns into independently deployable modules while retaining the original package as a deprecated compatibility shim.

Per Content Experience Architecture §2.2, experiences live in `workspaces/<experience>/`. **Phase 1** creates independently deployable catalog modules on `main`; **Phases 2–3** preserve URLs and migrate PAH/Git/sync state to L2/L3 per §2.3:

| Concern                                    | Phase 1 module                                                                                | Workspace (Phase 1)                                                                                                                  | Terminal owner / package (architecture §7.4, Phase 3)                                                                              |
| ------------------------------------------ | --------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------- |
| AAP identity + job templates               | `catalog-backend-module-aap`                                                                  | `workspaces/aap/plugins/`                                                                                                            | Same — `workspaces/aap/` experience                                                                                                |
| PAH + Git catalog sync (today’s providers) | `catalog-backend-module-content`                                                              | `workspaces/content-management/plugins/`                                                                                             | `adapter-automation-hub` (WP-041), `adapter-git` (WP-015), `content-type-collection-node` (WP-016), and catalog projector (WP-018) |
| EE **definition** lifecycle + build        | `EEEntityProvider` on the content catalog slice; lifecycle service used by scaffolder actions | `workspaces/content-management/plugins/` (`catalog-backend-module-content`); scaffolder actions in `workspaces/content-development/` | Content primitives and self-service owners per the current architecture work packages                                              |

The original `catalog-backend-module-rhaap` package is retained as a **deprecated shim** during migration.

### 1.1 Naming map (this document → architecture §2.2)

| Superseded terminology                                                  | Phase 1 package / workspace                                                              | Terminal naming (architecture §2.2)                                    |
| ----------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| `catalog-backend-module-portal-content`                                 | `catalog-backend-module-content` in `workspaces/content-management/`                     | Source modules + `catalog-backend-module-automation-content` on `main` |
| Superseded early-draft package names (pre-stack #1006)                  | `catalog-backend-module-content` in `workspaces/content-management/`                     | Same package name on `main`; Phase 1 merged via stack #1006            |
| `catalog-backend-module-portal-scaffolder`                              | EE + PAH/Git catalog slice under `workspaces/content-management/` (§13)                  | `scaffolder-backend-module-self-service` (architecture §7.4)           |
| `workspaces/self-service/` or `workspaces/portal-scaffolder/` (retired) | `workspaces/content-development/` (UI) + `workspaces/content-management/` (catalog peel) | Self-service experience per Content Experience Architecture §2.2       |
| `workspaces/content/plugins/…` (architecture §2.2 terminal path)        | L3 POC packages already under `workspaces/content-management/`                           | Terminal `automation-content-backend*` per §7.4                        |
| `scaffolder-backend-module-portal` / `…-backstage-rhaap` (legacy)       | `scaffolder-backend-module-content-development` in `workspaces/content-development/`     | `scaffolder-backend-module-self-service` (architecture §7.4)           |
| `portal-scaffolder` (frontend plugin id)                                | `workspaces/content-development/plugins/portal-scaffolder/`                              | Self-service experience per architecture §2.2                          |

### 1.2 Authoritative sources (implementation)

| Source                                                                       | Role                                                                                                                                                                 |
| ---------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Content Experience Architecture** (§7.3–§7.4, §2.2)                        | **Authoritative** for terminal package names, owning experiences, and provider boundaries for this split.                                                            |
| `docs/architecture/content-experience-refactor-and-sdk.md` (this repository) | Describes in-repo layout; may lag **`content-management`** / **`content-development`** on `main`. Prefer this research §1.1 + §13 for catalog split workspace paths. |
| `workspaces/content-management/README.md`                                    | L3 automation-content POC; separate from PAH/Git **catalog peel** (`catalog-backend-module-content`) but same experience axis.                                       |
| Scaffolder Implementation Guide (§11)                                        | Scaffolder **actions** in `content-development`; EE **definition** catalog registration on `catalog-backend-module-content` (`pluginId: catalog`, §4.6 / §13).       |

When this research disagrees with in-repo architecture markdown, **Content Experience Architecture §7.4** governs terminal ownership; Phase 1 package names in §1.1 are the split packages peeled from `catalog-backend-module-rhaap` (Phases 2–3 in §5 complete the migration).

---

## 2. Pre-Phase-1 Baseline

This section records the monolithic baseline that Phase 1 replaced. The current `main` composition and verification evidence are in §13.

### 2.1 Module Identity

```
workspaces/aap/plugins/catalog-backend-module-rhaap/
├── src/
│   ├── module.ts              # Backend module registration
│   ├── router.ts              # HTTP routes (~1200 lines)
│   └── providers/
│       ├── AAPEntityProvider.ts
│       ├── AAPJobTemplateProvider.ts
│       ├── PAHCollectionProvider.ts
│       ├── AnsibleGitContentsProvider.ts
│       ├── EEEntityProvider.ts
│       ├── config.ts          # Shared config reading
│       └── SyncStateTracker.ts
└── config.d.ts
```

**Package:** `@ansible/backstage-plugin-catalog-backend-module-rhaap`
**Backstage role:** `backend-plugin-module` (`pluginId: catalog`, `moduleId: rhaap`)

### 2.2 Entity Providers

| Provider                     | Config Key                | Source                                                | Catalog Output                           | Schedule          |
| ---------------------------- | ------------------------- | ----------------------------------------------------- | ---------------------------------------- | ----------------- |
| `AAPEntityProvider`          | `sync.orgsUsersTeams`     | AAP Controller                                        | `User`, `Group` (org/team), `aap-admins` | Per env           |
| `AAPJobTemplateProvider`     | `sync.jobTemplates`       | AAP job templates + surveys                           | `Template` entities                      | Same; can disable |
| `PAHCollectionProvider`      | `sync.pahCollections`     | PAH via ansible service                               | Collection entities                      | Per repository    |
| `AnsibleGitContentsProvider` | `sync.ansibleGitContents` | GitHub/GitLab crawl                                   | Repos + collections                      | Per org           |
| `EEEntityProvider`           | _(on-demand)_             | Legacy `POST /ansible/ee`, `DELETE /ansible/ee/:name` | `Component` (execution-environment)      | Delta mutations   |

Content Experience Architecture §7.2: this EE catalog holds **definitions** (`execution-environment.yml` / builder schema), not built images with digests and trust evidence (future content service).

### 2.3 HTTP Routes

| Route Group        | Path(s)                                         | Auth                                                                                                                                                     | Phase 1 owner                                                    |
| ------------------ | ----------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| Health             | `GET /health`                                   | Open (liveness only; no sync payload)                                                                                                                    | Each module that exposes health                                  |
| AAP identity sync  | `POST /ansible/sync/from-aap/orgs_users_teams`  | Superuser                                                                                                                                                | AAP                                                              |
| AAP templates sync | `POST /ansible/sync/from-aap/job_templates`     | Superuser                                                                                                                                                | AAP                                                              |
| Sync status        | `GET /ansible/sync/status` (+ per-module paths) | `catalogEntityRead`                                                                                                                                      | See §4.4                                                         |
| PAH content sync   | `POST /ansible/sync/from-aap/content`           | Superuser                                                                                                                                                | `catalog-backend-module-content` (Phase 3: L2/L3)                |
| SCM content sync   | `POST /ansible/sync/from-scm/content`           | Superuser                                                                                                                                                | `catalog-backend-module-content`                                 |
| EE register        | Legacy `POST /ansible/ee`                       | Removed during the ownership migration; current `main` intentionally returns `404` and the scaffolder invokes the injected EE lifecycle service directly | Removed compatibility surface                                    |
| EE delete          | Legacy `DELETE /ansible/ee/:name`               | Removed during the ownership migration; current `main` intentionally returns `404` and the lifecycle adapter owns cleanup                                | Removed compatibility surface                                    |
| EE build           | `POST /ansible/ee/build`                        | User + EE view permission                                                                                                                                | Self-service                                                     |
| Git helpers        | `GET /ansible/git/*`                            | Authenticated + perms                                                                                                                                    | `catalog-backend-module-content` → Phase 3: WP-015 `adapter-git` |

### 2.4 Permissions

Registered in `module.ts` via `ansiblePermissions`:

| Permission                            | Current Enforcement                     |
| ------------------------------------- | --------------------------------------- |
| `catalogEntityReadPermission`         | Sync status, git helpers                |
| `executionEnvironmentsViewPermission` | EE build, git file-content              |
| `gitRepositoriesViewPermission`       | Git routes                              |
| `collectionsViewPermission`           | Git file-content (any-of)               |
| `templatesViewPermission`             | Registered; enforced in self-service UI |

### 2.5 Downstream Consumers

| Consumer                             | Uses                                       | Contract                                                                                          |
| ------------------------------------ | ------------------------------------------ | ------------------------------------------------------------------------------------------------- |
| `auth-backend-module-rhaap-provider` | Catalog `User` entities from AAP sync      | Required by `usernameMatchingUser` unless `dangerouslyAllowSignInWithoutUserInCatalog` is enabled |
| Scaffolder autocomplete              | Collections, templates from catalog        | Entity query via catalog search API                                                               |
| Self-service UI                      | EE definition entities + lifecycle service | Entity shape, build route, and injected EE lifecycle adapter                                      |
| 3rd-party factory plugins            | Catalog entity kinds + annotations         | SDK contract (stable entity refs)                                                                 |

---

## 3. What Stays, What Moves

### 3.1 Entity Providers

| Provider                     | Owning experience (§7.4)                                | Phase 1 destination                                                                                           | Terminal destination (§7.4)                                             |
| ---------------------------- | ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| `AAPEntityProvider`          | AAP integration                                         | `catalog-backend-module-aap`                                                                                  | Same                                                                    |
| `AAPJobTemplateProvider`     | AAP integration                                         | `catalog-backend-module-aap`                                                                                  | Same                                                                    |
| `PAHCollectionProvider`      | Content management                                      | `catalog-backend-module-content` in `workspaces/content-management/` _(shim-only alternative: §4.5)_          | WP-041 `adapter-automation-hub` + WP-016 `content-type-collection-node` |
| `AnsibleGitContentsProvider` | Content management                                      | `catalog-backend-module-content` in `workspaces/content-management/`                                          | WP-015 `adapter-git`                                                    |
| `EEEntityProvider`           | Content development (UI) / content-management (catalog) | `catalog-backend-module-content` (§13); scaffolder actions in `scaffolder-backend-module-content-development` | Content primitives and typed self-service operations                    |

### 3.2 HTTP Routes

| Route Group            | Phase 1 destination                      | URL stability (Content Experience Architecture §7.7)                                  |
| ---------------------- | ---------------------------------------- | ------------------------------------------------------------------------------------- |
| AAP sync triggers      | `catalog-backend-module-aap`             | Same paths                                                                            |
| Sync status            | Per-module paths + shim aggregate (§4.4) | Same paths; client-side aggregation for split deployments                             |
| PAH / SCM content sync | `catalog-backend-module-content`         | Same paths until content service cutover                                              |
| EE register/delete     | Injected lifecycle adapter (§4.6)        | Legacy HTTP mutation routes intentionally removed; lifecycle behavior stays supported |
| EE build               | `catalog-backend-module-content`         | `POST /api/catalog/ansible/ee/build` remains supported                                |
| Git helpers            | `catalog-backend-module-content`         | Same paths; Phase 3 moves capability to WP-015 `adapter-git`                          |

### 3.3 Shared Infrastructure

| Component          | Phase 1                                                                                       | Terminal (Content Experience Architecture §7.4)                  |
| ------------------ | --------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| `config.ts`        | Per-module copy; each module reads only its config keys                                       | Per-package config in owning workspace                           |
| `SyncStateTracker` | Shared library or single writer in `catalog-backend-module-content`; aggregated status (§4.4) | `automation-content-backend` (canonical job/sync state, Phase 3) |
| `entityParser.ts`  | AAP parsing in AAP module; content parsing in `catalog-backend-module-content`                | Type modules in `content-type-*` (Phase 3)                       |
| Backstage signals  | Each module registers its own refresh signals                                                 | Projectors driven from content service outbox                    |

### 3.4 Permissions

| Permission                            | Post-split owner (Phase 1)                                          |
| ------------------------------------- | ------------------------------------------------------------------- |
| `catalogEntityReadPermission`         | Shared (Backstage core)                                             |
| `executionEnvironmentsViewPermission` | Self-service EE surface                                             |
| `gitRepositoriesViewPermission`       | `catalog-backend-module-content` → Phase 3: `adapter-git`           |
| `collectionsViewPermission`           | `catalog-backend-module-content` → Phase 3: Hub/collection adapters |
| `templatesViewPermission`             | Self-service UI                                                     |

---

## 4. Design Decisions

### 4.1 Minimal split preserves operator experience

Phase 1 creates independently loadable modules instead of one monolith. **AAP identity sign-in** requires the plugin set in §7.1 (catalog AAP module + auth provider), not the catalog module alone. Content and git sync run on `catalog-backend-module-content` in Phases 1–2; **Phase 3** moves those concerns to the architecture’s L2/L3 packages (§2.3).

### 4.2 URL paths stay stable

Supported HTTP routes for sync triggers, sync status, Git helpers, content sync, and EE build keep their paths during the Phase 1 split. The module serving the route changes; redirects are acceptable only where explicitly documented. The legacy EE registration and cleanup mutation routes are an intentional exception: current `main` does not register them, and the scaffolder uses the injected lifecycle service instead.

**Exception — sync status on split deployments:** Monolithic `GET /ansible/sync/status` is retained on the **deprecated shim** and, in stack [#1006](https://github.com/ansible/ansible-backstage-plugins/stack/1006), on the **content** catalog module for content-only bundles and UI fallback (§13.2). Other split bundles (§4.5) do not load the shim (§4.8); callers use per-module status paths or portal UI aggregation (§4.4).

RHDH `dynamic-plugins.yaml` changes from one entry to multiple.

### 4.3 Entity refs stay stable

Entity references (`user:default/alice`, `template:default/my-job`, etc.) are unchanged during the peel. Downstream consumers see no ref churn.

**Canonical state (Content Experience Architecture §1.3):** Long term, evidence and primitive history live in the **content service**; catalog entities are **projections**. This split keeps today’s catalog contracts stable while content management ingests built images and collections. Phase 1–2 catalog providers remain authoritative for **synced AAP identity/templates** and **EE definitions** until **Phase 3** content pipelines own those projections.

### 4.4 Sync status aggregation

**Decision:** Client-side aggregation (self-service UI), not a new server-side aggregator service.

**Route strategy:**

| Module                                      | Status endpoint                                                                                                                                  |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `catalog-backend-module-aap`                | `GET /ansible/sync/status/aap`                                                                                                                   |
| `catalog-backend-module-content`            | `GET /ansible/sync/status/content`                                                                                                               |
| `catalog-backend-module-content` (EE slice) | `GET /ansible/sync/status/self-service` _(served from content catalog module in as-built §13; no scheduled EE sync — push/register health only)_ |

The deprecated shim retains `GET /ansible/sync/status` (monolithic shape) for **shim-only** deployments. **Split deployments** (§4.5): the self-service UI (or other callers) requests each enabled endpoint in the table above and merges client-side. Legacy integrations that cannot call multiple endpoints should stay on **shim-only** until they migrate.

Terminal: `SyncStateTracker` state moves to `automation-content-backend`; catalog status endpoints become thin projections.

### 4.5 PAHCollectionProvider transition

`PAHCollectionProvider` calls `syncCollectionsByRepositories` from `IAAPService`. When the AAP integration split narrows `IAAPService`, the provider must use a content-owned contract or a documented compatibility shim.

**Call contract (must be preserved):**

```typescript
// PAHCollectionProvider.ts:231-258
syncCollectionsByRepositories(
  [this.pahRepositoryName], // repository selection (single repo)
  100, // limit per request
  signal, // AbortSignal for cancellation
): Promise<Collection[]> // result shape from AAPClient
```

PAH is **Galaxy v3 / Pulp**, not OCI. The current architecture assigns terminal ingestion to WP-041 `adapter-automation-hub` and interpretation to WP-016 `content-type-collection-node`, not to a permanent catalog-only provider.

**Phase 1 deployment bundles (mutually exclusive with overlapping providers — §4.8):**

1. **Shim only:** Load deprecated `catalog-backend-module-rhaap` (all providers + monolithic `GET /ansible/sync/status`).
2. **Split — AAP catalog sync only:** `catalog-backend-module-aap` (+ `auth-backend-module-rhaap-provider` when username-matched sign-in is required — §7.1).
3. **Split — content (PAH/Git):** Bundle 2 + `catalog-backend-module-content`.
4. **Split — full (includes EE definitions):** Bundle 3 with EE catalog slice on `catalog-backend-module-content` (`workspaces/content-management/`, §13) plus scaffolder actions in `workspaces/content-development/`. Required for `EEEntityProvider`, EE build, and lifecycle-adapter registration/cleanup.

**Forbidden:** Shim and any split module that registers the same entity providers (e.g. shim + `catalog-backend-module-content`). See §4.8.

**Phase 3:** Retire PAH/Git providers on `catalog-backend-module-content`; ingest via content service; `catalog-backend-module-automation-content` projects entities.

### 4.6 EE surface: lifecycle service and catalog attachment

`EEEntityProvider` remains a push-based definition provider, not registry/OCI ingestion. It registers through `catalogProcessingExtensionPoint` (`pluginId: 'catalog'`) on the content catalog slice. Scaffolder actions live in `workspaces/content-development/` and use an injected lifecycle service to register or clean up definitions.

Current `main` intentionally removed the legacy `POST /ansible/ee` and `DELETE /ansible/ee/:name` HTTP routes. Router tests assert `404` for both. `createEEDefinition` calls `eeLifecycle.unregisterExecutionEnvironment()` and `eeLifecycle.registerExecutionEnvironment()` directly, preserving lifecycle behavior without the old catalog HTTP mutation surface.

| Field                    | Value                                                                                                      |
| ------------------------ | ---------------------------------------------------------------------------------------------------------- |
| Workspace (UI / actions) | `workspaces/content-development/plugins/` (`scaffolder-backend-module-content-development`)                |
| Catalog module (§13)     | `workspaces/content-management/plugins/` (`catalog-backend-module-content`, content slice)                 |
| Catalog registration     | `pluginId: 'catalog'` on `catalog-backend-module-content` (as-built §13; research alias `self-service-ee`) |
| Scaffolder actions       | `scaffolder-backend-module-content-development` on `main`                                                  |
| Lifecycle contract       | `eeEntityLifecycleServiceRef` injected into the scaffolder action                                          |

**Current route and lifecycle behavior:**

| Route                             | Auth / behavior                                                                                                                                            |
| --------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Legacy `POST /ansible/ee`         | Not registered; returns `404`                                                                                                                              |
| Legacy `DELETE /ansible/ee/:name` | Not registered; returns `404`                                                                                                                              |
| `POST /ansible/ee/build`          | User/external access + `executionEnvironmentsViewPermission` + catalog read                                                                                |
| Lifecycle service                 | Caller credentials flow through `registerExecutionEnvironment` / `unregisterExecutionEnvironment`; provider-managed recreates can skip destructive cleanup |

`createEEDefinition` invokes lifecycle cleanup immediately before SCM hand-off or re-registration. Extraction must preserve caller-scoped permissions and the provider-managed no-op behavior.

#### _(Research)_ separate EE catalog module

Earlier peel drafts introduced a dedicated catalog `moduleId` (e.g. `self-service-ee`) colocated with scaffolder in a single workspace. **Operator migration** does not use that layout; see §7.1 and §13.1 (EE on `catalog-backend-module-content`).

### 4.7 Git helpers

**Resolved:** `GET /ansible/git/file-content` and related Git helpers move to the **content management** source axis through WP-015 `adapter-git`. Phase 1 keeps them on `catalog-backend-module-content` with the same paths and permissions until the adapter and WP-014 compatibility surface ship.

### 4.8 Migration safety — duplicate providers

Loading the deprecated shim together with split modules that register the same entity providers causes **duplicate catalog entities** and inconsistent sync state.

**Required controls:**

| Layer             | Requirement                                                                                                                                                                                  |
| ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Runtime**       | On backend startup, detect overlapping provider keys / duplicate `moduleId` registrations between shim and split modules; **fail fast** with a clear config error (do not log-and-continue). |
| **Operator docs** | Migration checklist (as-built): §7.4; config keys §7.3; exactly one of {shim, split set}.                                                                                                    |
| **CI**            | Dev-app or integration test that asserts backend refuses config with shim + `catalog-backend-module-content` both enabled.                                                                   |
| **Packaging**     | `dynamic-plugins.yaml` examples show mutually exclusive bundles (AAP-only, split without shim, shim-only legacy).                                                                            |

---

## 5. Phases

### Phase 0 — Contract Inventory

| Item                                                                        | Status   |
| --------------------------------------------------------------------------- | -------- |
| Document all entity provider outputs (kinds, refs)                          | ✅       |
| Document all HTTP routes with auth requirements                             | ✅       |
| Map downstream consumers to entity/route dependencies                       | ✅       |
| Identify sync status aggregation requirements                               | ✅       |
| Map Phase 0–3 split to Content Experience Architecture §7.4 terminal owners | ✅ (§12) |

### Phase 1 — Split the Backend Module (complete)

| Item                                                                           | Completion evidence                                                                                |
| ------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------- |
| Create `workspaces/aap/plugins/catalog-backend-module-aap/`                    | Merged in [#979](https://github.com/ansible/ansible-backstage-plugins/pull/979); `moduleId: 'aap'` |
| Create `workspaces/content-management/plugins/catalog-backend-module-content/` | Merged in #979 with PAH, Git, and EE registration on the content slice                             |
| Split configuration and legacy fallback                                        | Merged in [#980](https://github.com/ansible/ansible-backstage-plugins/pull/980)                    |
| Implement §4.8 duplicate-provider fail-fast                                    | Slice guard and registration tests merged in #979–#980                                             |
| Aggregate split sync status in the portal UI                                   | Merged in [#981](https://github.com/ansible/ansible-backstage-plugins/pull/981)                    |
| Deprecate original package                                                     | `catalog-backend-module-rhaap` remains a `slice: 'all'` shim with a deprecation warning            |

**Phase 1 verification:**

- **Complete in source tests:** independent AAP module startup, split config with `rhaap` fallback, shim/split conflict rejection, per-slice status routes, legacy combined-status fallback, and portal UI aggregation.
- **Complete in the development backend:** both split modules are loaded with the automation-content backend and projector.
- **Intentional contract change:** legacy `POST /ansible/ee` and `DELETE /ansible/ee/:name` are no longer registered and return `404`. Scaffolder actions use the injected EE lifecycle adapter directly. `POST /ansible/ee/build` remains supported.
- **Deferred to Phase 2:** packaged dynamic-plugin startup, shim-disabled operator deployment, self-service smoke coverage, and rollout/rollback verification.
- **Deferred to Phase 3:** terminal content ownership and removal of content-side implementation from AAP-owned common packages.

### Phase 2 — Product Rollout and Compatibility Verification

| Item                                                 | Notes                                                                                         |
| ---------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| Publish and consume the complete split artifacts     | Packaging must include both catalog modules from a release ref containing #979–#981           |
| Verify supported routes with packaged split modules  | Exercise per-slice status, manual sync, Git helpers, EE build, permissions, and failure paths |
| Update RHDH/operator/Helm/local bundle configuration | Load split modules with the shim disabled; never load overlapping shim and split providers    |
| Migrate configuration                                | Prefer explicit `catalog.providers.aap` and `catalog.providers.content`; retain rollback plan |
| Document upgrade, rollback, and deprecation          | Catalog guide, changelog/release note, operator and air-gap guidance                          |
| Run non-production smoke and end-to-end verification | AAP-only, content, and full bundles; preserve customer self-service journeys                  |

### Phase 3 — Canonical Content Ownership and Legacy Retirement

| Item                                                                      | Current architecture work package                                           |
| ------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| Extract Automation Hub ingestion from `PAHCollectionProvider`             | `adapter-automation-hub` (WP-041) + `content-type-collection-node` (WP-016) |
| Extract Git discovery and file reads from `AnsibleGitContentsProvider`    | `adapter-git` (WP-015)                                                      |
| Persist canonical observations, reconciliation, jobs, and events          | Durable state and outbox (WP-009–WP-010)                                    |
| Project catalog entities from canonical content                           | `catalog-backend-module-content-primitives` catalog projector (WP-018)      |
| Preserve supported compatibility routes during migration                  | `content-compatibility` (WP-014)                                            |
| Retire interim providers, shim, fallback, and legacy packages after gates | Cross-surface parity and measured-zero-use gates (WP-038–WP-039)            |

---

## 6. Contracts

| Consumer                | Contract                                                 | Phase 1 provider                                                                                                               | Terminal (architecture)                                    |
| ----------------------- | -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------- |
| Auth provider           | Catalog `User` entities with stable refs                 | AAP catalog module                                                                                                             | Same                                                       |
| Scaffolder autocomplete | Catalog entity query API unchanged                       | Backstage catalog core                                                                                                         | Same; long term via content client ops                     |
| Self-service UI         | EE definition shape, build route, and lifecycle behavior | `catalog-backend-module-content` (EE provider) + injected lifecycle adapter in `scaffolder-backend-module-content-development` | Content primitives and self-service owners                 |
| Operators               | Mutually exclusive dynamic plugin bundles                | Updated `dynamic-plugins.yaml`                                                                                                 | Per-experience images (Content Experience Architecture §8) |

**Semver:** Internal split — minor bump on new packages; major bump on deprecated shim with breaking removal timeline.

---

## 7. Operator Impact

**How to use this section:** Phase 1 stack [#1006](https://github.com/ansible/ansible-backstage-plugins/stack/1006) is merged. **§7.3–§7.4** describe the source-level split and the intended operator migration. Production rollout still requires Phase 2 packaging, bundle, upgrade, rollback, and deployed verification work. Deployment bundles in §4.5 and narrative in §1–§6 cover **Phases 1–3**; labels _(research)_ mark superseded options operators should **not** deploy.

### 7.1 AAP identity deployment (catalog vs auth)

| Goal                                                            | Required dynamic plugins (as-built — §7.4)                                                                                                                                            |
| --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| AAP org/user/job-template **catalog sync**                      | `catalog-backend-module-aap`                                                                                                                                                          |
| AAP **username-matched sign-in** (`usernameMatchingUser`, §2.5) | `catalog-backend-module-aap` **and** `auth-backend-module-rhaap-provider`                                                                                                             |
| PAH/Git catalog sync                                            | `catalog-backend-module-content` (`workspaces/content-management/`) — bundle 3                                                                                                        |
| EE definitions (scaffolder / portal)                            | Same **`catalog-backend-module-content`** (PAH/Git/EE catalog slice) **plus** `scaffolder-backend-module-content-development` — bundle 4; not a separate EE-only catalog module (§13) |

Loading only `catalog-backend-module-aap` without the auth provider breaks sign-in for deployments that rely on catalog-backed user matching.

_(Research)_ An earlier peel sketch modeled EE as its own catalog module (`moduleId: self-service-ee`, config `catalog.providers.self-service-ee`). **Do not use that layout for migration** — EE catalog registration is folded into `catalog-backend-module-content` (§13).

### 7.2 Operator summary

| Area                   | Before (Today)                      | After Phase 1                                                                     |
| ---------------------- | ----------------------------------- | --------------------------------------------------------------------------------- |
| `dynamic-plugins.yaml` | One `catalog-backend-module-rhaap`  | Mutually exclusive bundles per §4.5 (shim **or** split 2/3/4)                     |
| Config keys            | All under `catalog.providers.rhaap` | `catalog.providers.aap` / `catalog.providers.content` (+ shim fallback) — §7.3    |
| Migration checklist    | Implicit monolith                   | **As-built:** §7.4 (plugins + config + sync + cutover)                            |
| Sync URLs              | Monolithic `/ansible/sync/status`   | Shim-only: unchanged; split: per-module status paths + UI aggregation (§4.2–§4.4) |
| Minimal AAP identity   | Full `catalog-backend-module-rhaap` | `catalog-backend-module-aap` + `auth-backend-module-rhaap-provider` (§7.1)        |

### 7.3 Configuration migration (as-built)

There is **no automatic config rewrite**. Operators **copy** `catalog.providers.rhaap.<env>` subtrees to the slice keys below **before** enabling split catalog modules (stack PR [#980](https://github.com/ansible/ansible-backstage-plugins/pull/980)). Split modules read their slice key first and **fall back** to `catalog.providers.rhaap` when the slice key is unset (compatibility during cutover; prefer explicit slice keys for new deployments).

| Monolithic (per env)                                    | As-built (same `<env>`)                                   | Catalog module                   |
| ------------------------------------------------------- | --------------------------------------------------------- | -------------------------------- |
| `catalog.providers.rhaap.<env>.sync.orgsUsersTeams`     | `catalog.providers.aap.<env>.sync.orgsUsersTeams`         | `catalog-backend-module-aap`     |
| `catalog.providers.rhaap.<env>.sync.jobTemplates`       | `catalog.providers.aap.<env>.sync.jobTemplates`           | `catalog-backend-module-aap`     |
| `catalog.providers.rhaap.<env>.sync.pahCollections`     | `catalog.providers.content.<env>.sync.pahCollections`     | `catalog-backend-module-content` |
| `catalog.providers.rhaap.<env>.sync.ansibleGitContents` | `catalog.providers.content.<env>.sync.ansibleGitContents` | `catalog-backend-module-content` |

**Example (copy per environment):**

```yaml
# Before (monolith) — one env block
catalog:
  providers:
    rhaap:
      development:
        sync:
          orgsUsersTeams: { schedule: { ... } }
          jobTemplates: { enabled: true, schedule: { ... } }
          pahCollections: { ... }
          ansibleGitContents: { ... }

# After (split, as-built) — same development subtree on both slice keys
catalog:
  providers:
    aap:
      development:
        sync:
          orgsUsersTeams: { schedule: { ... } }
          jobTemplates: { enabled: true, schedule: { ... } }
    content:
      development:
        sync:
          pahCollections: { ... }
          ansibleGitContents: { ... }
```

**EE definitions (as-built):** Copy any EE-related provider settings from `catalog.providers.rhaap.<env>` into the matching **`catalog.providers.content.<env>`** tree. `EEEntityProvider` registers on **`catalog-backend-module-content`** (§13), not on a separate catalog module.

**Shim:** `catalog-backend-module-rhaap` continues to read only `catalog.providers.rhaap` until removed.

Cut over the config and module bundle together. The shim rejects a configured
`catalog.providers.content` root (including an empty one), because APME and EE
consumers prefer that root while the shim would still ingest `rhaap` sources.
The split AAP module also rejects a configured `aap` root without identity sync
when legacy identity publishers remain under `rhaap`. Move `sync.orgsUsersTeams`
to `aap`, or leave the `aap` root unset to retain the legacy fallback.
Conversely, the shim rejects moving identity publishers exclusively to `aap`
before replacing the shim with the split AAP module.

Custom hosts using `AAPEntityProvider.fromConfig` with an injected task runner
can still omit the sync block. Every runner-activated environment must use the
sign-in identity mode and organizations included in the provisioning/membership
scope. Conflicting runner environments fail before providers are created; add
explicit `sync.orgsUsersTeams` blocks for all intended identity environments.

#### _(Research)_ alternate config layout — separate EE catalog module

| Old / monolithic | Keys under _(research)_ `catalog.providers.self-service-ee` | Module _(research)_                       |
| ---------------- | ----------------------------------------------------------- | ----------------------------------------- |
| EE provider sync | `catalog.providers.self-service-ee.*`                       | Standalone EE catalog slice (§4.6 sketch) |

Superseded by the as-built table above and §13.1 (EE folded into `catalog-backend-module-content`).

### 7.4 Operator migration checklist (as-built)

Use with §4.5 bundles and §4.8 duplicate-provider rules. Mirrors §13.2 contracts.

1. **Choose one bundle:** Shim-only **or** split set (2 / 3 / 4) — never shim **and** a split module that registers overlapping providers.
2. **`dynamic-plugins.yaml`:** Replace monolith with the packages for that bundle:
   - **Shim:** `catalog-backend-module-rhaap` only.
   - **Split AAP:** `catalog-backend-module-aap` (+ `auth-backend-module-rhaap-provider` when §7.1 sign-in applies).
   - **+ Content:** add `catalog-backend-module-content` (`workspaces/content-management/`).
   - **+ EE definitions / scaffolder:** keep `catalog-backend-module-content`; add `scaffolder-backend-module-content-development` (`workspaces/content-development/`) for scaffolder actions — **do not** add a separate EE catalog-only module.
3. **Configuration:** Per §7.3, copy `catalog.providers.rhaap.<env>` sections to `catalog.providers.aap.<env>` and/or `catalog.providers.content.<env>` (include EE-related keys under **content**).
4. **Sync status:** On split bundles, use per-slice URLs in §4.4 / §13.2; portal UI aggregates. Content-only split may still expose legacy `GET /ansible/sync/status` on the content catalog module (§4.2). Shim-only keeps monolithic `/ansible/sync/status`.
5. **Verify** the split bundle with the shim **disabled** in a non-production revision; then switch bundles in one step and retire the shim.

---

## 8. Open Questions

| Question                                                           | Status                                                                                   |
| ------------------------------------------------------------------ | ---------------------------------------------------------------------------------------- |
| Should sync status be aggregated server-side or client-side?       | ✅ Resolved — client-side (§4.4)                                                         |
| Should `PAHCollectionProvider` stay in catalog or move to content? | ✅ Resolved — Phase 1–2 on `catalog-backend-module-content`; Phase 3 uses WP-041/WP-016  |
| Should Git helpers move to content or stay with catalog?           | ✅ Resolved — Phase 1–2 on content module; Phase 3 uses `adapter-git` (WP-015)           |
| What is the minimal dynamic plugin set for AAP-only identity sync? | ✅ Resolved — `catalog-backend-module-aap` + `auth-backend-module-rhaap-provider` (§7.1) |

---

## 9. Source File Map

| Concern                      | Current path after Phase 1                                              | Terminal direction                                                           |
| ---------------------------- | ----------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| AAP providers                | `backstage-rhaap-common/src/catalog/providers/`                         | Same AAP-owned module                                                        |
| Content providers            | `catalog-backend-module-content/src/providers/`                         | WP-041/WP-015 adapters + WP-016 type adapter + WP-018 projector              |
| EE provider                  | `workspaces/content-management/plugins/catalog-backend-module-content/` | Content primitives/self-service ownership                                    |
| AAP and content routes       | `backstage-rhaap-common/src/catalog/router.ts`                          | Owner-local APIs with WP-014 compatibility aliases                           |
| EE mutation lifecycle        | Injected `eeEntityLifecycleServiceRef`; legacy mutation routes removed  | Typed content/self-service operations                                        |
| `SyncStateTracker`           | `backstage-rhaap-common/src/catalog/providers/`                         | Durable canonical state and outbox (WP-009–WP-010)                           |
| Config / module registration | Split AAP/content modules plus deprecated `rhaap` shim                  | Per-experience bundles; compatibility removed only after WP-038/WP-039 gates |

---

## 10. Alignment with Sibling Efforts

| Related Effort                                     | Relevance                                                                                                                |
| -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| AAP integration split                              | Defines `IAAPService` boundary; catalog uses it via `ansibleServiceRef`                                                  |
| Scaffolder implementation guide                    | Actions in scaffolder backend module; EE **definition** catalog surface owned by self-service (§4.6), not content        |
| Content workspace (`content-management` on `main`) | Terminal home for PAH/Git/sync state per Content Experience Architecture §7.4; L3 POC packages coexist with catalog peel |
| Portal core                                        | ContributionRegistry; no direct catalog dependency                                                                       |

---

## 11. References

| Document                                                   | Description                                                                                |
| ---------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| Content Experience Architecture                            | Target architecture — §1.3, §2.2, §2.3, §2.5, §7.3–§7.4, §7.7, §8 (authoritative per §1.2) |
| `docs/architecture/content-experience-refactor-and-sdk.md` | In-repo layout; cross-check against `content-management` / `content-development` on `main` |
| AAP Integration Implementation Guide                       | AAP workspace split — keep/leave tables                                                    |
| Scaffolder Implementation Guide                            | Scaffolder action split                                                                    |
| `docs/plugins/catalog.md`                                  | Official operator catalog documentation                                                    |

---

## 12. Alignment with Content Experience Architecture

| Architecture work area                        | Terminal package / owner                                    | Phase 1–2 state                                                                                     | Status                                                    |
| --------------------------------------------- | ----------------------------------------------------------- | --------------------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| EE definition lifecycle                       | Content primitives/self-service typed operations            | EE provider remains in `catalog-backend-module-content`; scaffolder uses injected lifecycle adapter | **Partial:** legacy mutation routes intentionally removed |
| `PAHCollectionProvider`                       | WP-041 `adapter-automation-hub` + WP-016 collection adapter | `catalog-backend-module-content`                                                                    | **Phase 3**                                               |
| `AnsibleGitContentsProvider`                  | WP-015 `adapter-git`                                        | `catalog-backend-module-content`                                                                    | **Phase 3**                                               |
| Canonical sync state                          | WP-009/WP-010 durable state and outbox                      | `SyncStateTracker` remains in AAP common; content providers keep local in-memory state              | **Phase 3**                                               |
| Catalog projection                            | WP-018 `catalog-backend-module-content-primitives`          | Direct catalog providers remain active                                                              | **Phase 3**                                               |
| Supported compatibility routes                | WP-014 `content-compatibility`                              | Split routes and combined-status fallback are covered in source tests                               | **Phase 2 deployed verification outstanding**             |
| `AAPEntityProvider`, `AAPJobTemplateProvider` | `catalog-backend-module-aap`                                | Same                                                                                                | **Complete**                                              |
| Workspace import boundaries                   | Owner-local packages                                        | CI checks exist; AAP common still contains content-side catalog implementation                      | **Phase 1 checks complete; terminal cleanup outstanding** |

---

## 13. Phase 1 completion checkpoint (stack #1006 — merged)

> **Current `main`:** [Stack #1006](https://github.com/ansible/ansible-backstage-plugins/stack/1006) is merged. **`catalog-backend-module-aap`**, **`catalog-backend-module-content`**, and **`backstage-rhaap-common/src/catalog`** are available in source and loaded by the development backend. The deprecated **`catalog-backend-module-rhaap`** shim remains for compatibility. Product/operator adoption is Phase 2 work.

This section records Phase 1 completion for AAP-98845. §1–§12 describe **Phases 0–3** end to end. **Phases 2–3 remain open** per §5: downstream rollout is not implied by the source merge, and the Phase 1 content module is not the terminal canonical-content architecture.

### 13.0 Merged stack

| Item                                                                           | Role                                                                                |
| ------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------- |
| [Stack #1006](https://github.com/ansible/ansible-backstage-plugins/stack/1006) | Phase 1 peel delivery vehicle (AAP-98845), complete                                 |
| [#979](https://github.com/ansible/ansible-backstage-plugins/pull/979)          | Module split + shared `rhaap-common/catalog`, merged                                |
| [#980](https://github.com/ansible/ansible-backstage-plugins/pull/980)          | Config peel (`catalog.providers.aap` / `content`), merged                           |
| [#981](https://github.com/ansible/ansible-backstage-plugins/pull/981)          | UI aggregation + tests, merged                                                      |
| [#997](https://github.com/ansible/ansible-backstage-plugins/pull/997)          | Earlier EE route authorization hardening; mutation routes were subsequently removed |

Status at this research revision: stack PRs are merged through #981. The first commit in #981 was rebased onto the then-current `main` tip before squash merge; the stack was not merged by bypassing its base.

### 13.1 Package and workspace mapping on `main`

| Superseded name (§1.1)                                        | Phase 1 stack layout (PRs [#979](https://github.com/ansible/ansible-backstage-plugins/pull/979)–[#981](https://github.com/ansible/ansible-backstage-plugins/pull/981))      |
| ------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Shared provider library (was discussed as a separate package) | **`@ansible/backstage-rhaap-common/catalog`** — providers, sync router, `createCatalogModule()`, slice guard (`workspaces/aap/plugins/backstage-rhaap-common/src/catalog/`) |
| Early-draft content catalog package names                     | **`catalog-backend-module-content`** in **`workspaces/content-management/plugins/`**                                                                                        |
| `catalog-backend-module-aap`                                  | Unchanged — **`workspaces/aap/plugins/`**                                                                                                                                   |
| Separate EE catalog module (`self-service-ee`)                | **Folded into `catalog-backend-module-content`** (content slice registers PAH, Git SCM, and EE)                                                                             |
| `workspaces/portal-scaffolder/` (retired experience root)     | **Not on `main`**; UI + scaffolder actions in **`workspaces/content-development/`** (`portal-scaffolder`, `scaffolder-backend-module-content-development`)                  |
| Monolith migration                                            | **`catalog-backend-module-rhaap`** remains a **deprecated shim** (`slice: 'all'`)                                                                                           |

### 13.2 Current contracts and intentional changes

**Operator steps:** §7.4 (migration checklist) and §7.3 (config copy).

- Supported sync, status, Git helper, EE build, and entity-ref contracts remain available through the split composition.
- Legacy EE mutation routes **`POST /ansible/ee`** and **`DELETE /ansible/ee/:name`** are intentionally removed and return `404`; the scaffolder invokes the injected lifecycle adapter directly.
- **§4.8** slice guard: shim cannot load with any split slice module.
- Split sync status: `/ansible/sync/status/aap`, `/ansible/sync/status/content`, `/ansible/sync/status/self-service` (EE status via content module router slice).
- Legacy combined `GET /ansible/sync/status` on the **content** catalog module for content-only deployments and portal client fallback (§4.2).
- Config peel (PR 2): `catalog.providers.aap` / `catalog.providers.content` with **`catalog.providers.rhaap` fallback**.

### 13.3 Open follow-up

- Phase 2 packaging, operator/Helm/local configuration, upgrade/rollback documentation, and deployed verification.
- Terminal **canonical content service** ownership using WP-041/WP-015 adapters, WP-016 type handling, WP-009/WP-010 durable state, WP-018 catalog projection, and WP-014 compatibility.
- Moving content-side implementation out of **`aap`** `backstage-rhaap-common/catalog` into owner-local content packages.
- EE **scaffolder actions** remain in scaffolder modules; EE **catalog entities** are registered by the content catalog module.

---

_Generated with AI assistance: Codex / GPT-5 (OpenAI)_
