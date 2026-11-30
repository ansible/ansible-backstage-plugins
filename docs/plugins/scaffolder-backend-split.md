# Scaffolder backend split — operator install

The monolithic `@ansible/plugin-scaffolder-backend-module-backstage-rhaap` package is gone. Load these four modules together. Do not also load the removed package; the two generations register the same action and autocomplete IDs.

| Package                                                         | Role                                                                    |
| --------------------------------------------------------------- | ----------------------------------------------------------------------- |
| `@ansible/backstage-plugin-catalog-backend-module-aap`          | AAP catalog                                                             |
| `@ansible/plugin-scaffolder-backend-module-aap`                 | `rhaap:*` actions, template filters, autocomplete id `aap-api`          |
| `@ansible/backstage-plugin-catalog-backend-module-content`      | PAH, Git, and execution-environment catalog providers                   |
| `@ansible/plugin-scaffolder-backend-module-content-development` | Creator actions, autocomplete id `portal-catalog`, EE lifecycle adapter |

The portal-core backend already registers this set in `workspaces/portal-core/packages/backend/src/index.ts`.

Template autocomplete `aap-api-cloud` is removed. Use `aap-api` for Controller resources and `portal-catalog` for collections.

Dynamic export embeds `@ansible/portal-plugin-node` inside the content catalog module and the content-development scaffolder module. Install each module once. A second copy registers duplicate provider or action IDs.

`@ansible/content-development-common`, `@ansible/plugin-scaffolder-backend-module-content-development`, and `@ansible/portal-scaffolder-common` do not depend on `@ansible/backstage-rhaap-common`. The frontend `@ansible/portal-scaffolder` plugin still does. `scripts/check-scaffolder-split-boundaries.test.mjs` checks those edges, the backend imports, and the embed flags. It does not start the backend or run an execution-environment template. That end-to-end check stays a manual dev-app run, as noted under Phase 1 in the scaffolder implementation guide.
