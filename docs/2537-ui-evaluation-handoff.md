# 2537 UI evaluation handoff

## Status and scope

Branch: `codex/2537-ui-evaluation` on `tanwigeetika1618/ansible-backstage-plugins`.

Based on stock Details proof PR #1142 (`0862bf461b7073e4c89c707a8793a2f304c2051b`), plus the recovered header/Templates/catalog experiments. This is an **evaluation branch**, not a final migration implementation. It does not modify or replace Rakesh's PR #1149 and does not contain his unpushed changes.

The [illustrated decision record](ui-decisions/2537-header-comparison/README.md) contains the recommendation, alternative, actual ladder ownership and pending sign-off. The images are historical development-app captures, not evidence that the new dynamic packaging or RHDH theme works.

**Blocker:** Tanwi and Rakesh have not completed RHDH/automation-portal-local setup and theme validation. Nilashish can exercise this branch on his working host. A passing export does not close that blocker.

## Get the branch without disturbing another checkout

```sh
git clone --branch codex/2537-ui-evaluation --single-branch https://github.com/tanwigeetika1618/ansible-backstage-plugins.git ansible-2537-evaluation
cd ansible-2537-evaluation
./install-deps
```

Use your own gitignored credentials/config. None are supplied by this branch. Do not copy another person's `.env` or replace your working host configuration wholesale.

## Opt in

Merge these keys into the local app config / RHDH host config, preserving your existing `app.extensions` entries:

```yaml
portal:
  uiEvaluation:
    enabled: true
app:
  extensions:
    - entity-card:portal-scaffolder/repository-proof-readme: true
    - entity-card:portal-scaffolder/repository-proof-info: true
    - entity-content:portal-scaffolder/repository-proof-ci: true
    - entity-content:portal-scaffolder/repository-proof-collections: true
```

Keep the native frontend and normal supported auth/provider setup. The stock catalog and scaffolder plugins and their routes must be available. The proof uses real catalog data, not a seeded fake success state. Use the host's existing registration flow for a permitted repository, or a controlled backend file location; obtain its actual `metadata.name` from the catalog. No credential, public-org crawl or production write is required just to compare headers.

## Development app

```sh
yarn start
```

Open the URLs below on the frontend origin. **Use a full reload when switching modes**, since feature selection happens at app startup. The query switches are evaluation-only; they are not proposed customer URLs.

- Stock app with no experiment query: `/create/templates`
- Templates hybrid arrangement: `/create/templates?headerProof=unified-hybrid`
- Templates common BUI arrangement: `/create/templates?headerProof=unified-bui`
- Lower-cost Templates list comparison: `/create/templates?headerProof=lowcost` (still has an L2 layout swap and L3 action; not untouched L1)
- MUI-based catalog body, hybrid arrangement: `/catalog?catalogProof=stock&headerProof=unified-hybrid`
- MUI-based catalog body, common BUI arrangement: `/catalog?catalogProof=stock&headerProof=unified-bui`
- BUI catalog body, hybrid arrangement: `/catalog?catalogProof=stock&headerProof=unified-hybrid&catalogBody=bui`
- BUI catalog body, common BUI arrangement: `/catalog?catalogProof=stock&headerProof=unified-bui&catalogBody=bui`
- Details hybrid: `/catalog/<namespace>/component/<actual-entity-name>?headerProof=unified-hybrid`
- Details common BUI: `/catalog/<namespace>/component/<actual-entity-name>?headerProof=unified-bui`

The screenshot-oriented Templates modes deliberately replace the list composition (L4) while retaining stock cards/wizard dependencies. Do not report them as complete stock-list reuse. Both arrangements contain our layout code. The BUI catalog uses the shared SDK composition; Collections column reconfiguration tests are not a full Collections page. EE delivery is excluded.

## Dynamic-plugin export and host check

```sh
yarn workspace @ansible/portal-scaffolder export-dynamic
```

The package exposes normal `./alpha` plus typed `./evaluation-app`, `./evaluation-scaffolder`, `./evaluation-entity` frontend modules and a `./evaluation-catalog` catalog-plugin variant. The pinned exporter does not advertise FrontendFeatureLoader, so `./evaluation` is used only by the local NFS app (gated by the config flag). The typed dynamic entries call the same feature factories. Dynamic header/list modules select their changes using the experiment URL; remove proof query parameters and reload to deactivate them.

On your already-working PR #22 automation-portal-local workflow, set `PLUGIN_REPO` to this checkout and build/export/reload the same packages your workflow normally uses. Where your checkout provides the confirmed target:

```sh
make nfs-dev PLUGIN_REPO=/absolute/path/to/ansible-2537-evaluation
```

Check `make help` / your runbook before using a target absent in your checkout. This branch does not patch automation-portal-local, restart services, change its secrets or provide a new host runbook. Re-export the updated portal-scaffolder and embedded SDK; using an old packed plugin will not contain these experiments.

Before diagnosing colors/layout, verify the exported package advertises the four `./evaluation-*` entries in `backstage.features` and the host actually loads it alongside the normal `./alpha` feature. Verify there is one effective catalog plugin; the evaluation loader uses `catalogPlugin.withOverrides` to replace the catalog renderer/bridge in selected modes. Discovery or duplicate-plugin failures are packaging/integration failures to investigate, not proof of a theme defect.

Use the URL matrix on the RHDH frontend origin. The exported catalog variant has pluginId `catalog`: use it as the effective catalog plugin for the experiment, retaining required host customizations. If discovery installs it alongside another effective catalog plugin, stop and resolve the duplicate in the host feature wiring. Do not silently disable unrelated host features. This host integration remains an explicit validation item.

## What to verify and report

1. Record RHDH image/digest, plugin commit, browser, theme, URL, authenticated identity and enabled modules.
2. Compare all three page types in both header modes. Required actions, navigation, breadcrumbs, focus and tabs must work; source code presence alone is insufficient.
3. Open Details' complete stock menu and BUI Actions menu; compare the actual item set and permissions. Inspect disabled actions, dialogs, failed requests and safe read-only action execution. The action bridge was added to preserve stock actions, but host execution is not already validated.
4. Check light/dark and narrow layouts, outlined-button/select requirements, text contrast and content/nav spacing. The proof does not implement extra CSS solely to match prototype borders.
5. Compare MUI-based and BUI catalog controls. Use empty, populated and multi-page data; verify All/Starred, Source, Tags, search, pagination, source/details links and row menus.
6. Treat unknown Findings/Synced values honestly; real domain actions require their services and are not covered by layout screenshots. Existing sync buttons can trigger real operations: use permitted test data only.
7. Separate host theme defects from our composition defects and missing configuration. File confirmed RHDH-owned defects with a versioned reproducer and screenshot.
8. Attach results to the decision record: Pass/Fail/Blocked, evidence and named follow-up. UX/product sign-off remains pending until recorded.

## Disabling and checks

Set `portal.uiEvaluation.enabled: false` and remove the four optional entity content/card overrides to return to ordinary discovery. Use a full reload and remove proof query parameters. No production feature flag is proposed by this temporary experiment.

```sh
yarn tsc
yarn workspace @ansible/portal-scaffolder test src/evaluation src/proof --watch=false --runInBand
yarn workspace @ansible/portal-plugin-sdk test PortalCatalogBody --watch=false --runInBand
```

The decision record and verification file distinguish historical results from checks executed on this recovered branch. Do not infer successful RHDH loading from local tests or export alone.
