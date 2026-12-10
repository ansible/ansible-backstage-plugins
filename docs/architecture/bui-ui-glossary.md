# Portal UI glossary

Use these terms in [UI decision records](bui-ui-decision-tree.md). Use the
code and configuration names to find where each item is defined.

## Backstage and the Portal

| Term                             | Meaning                                                                                                                                           | Code or configuration                                                         |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| Backstage                        | The framework used to build the Portal and its plugins.                                                                                           | `@backstage/*`                                                                |
| Red Hat Developer Hub (RHDH)     | Red Hat's product that packages Backstage, chooses plugin versions, and sets app defaults and theme. It can include Backstage UI and Material UI. | Host dependencies, app configuration, and dynamic plugin manifests            |
| Automation Portal                | An Ansible developer portal built on RHDH from Ansible plugins and workflows.                                                                     | `@ansible/*`                                                                  |
| New frontend system (NFS)        | Backstage's newer system for building apps from extensions.                                                                                       | `createApp`, `createFrontendPlugin`, `createFrontendModule`, `app.extensions` |
| Legacy mount-point configuration | An older RHDH setting that places a plugin component in a named location, such as a tab on an entity page.                                        | `dynamicPlugins.frontend.<plugin>.mountPoints`                                |
| Registration and wiring          | Registration makes an extension available in the app. Wiring connects it to a page or input. A package can be installed but still need both.      | `features`, `app.packages`, `app.extensions`, `attachTo`                      |

## Composition and rendering

| Term                        | Meaning                                                                                   | Example                                      |
| --------------------------- | ----------------------------------------------------------------------------------------- | -------------------------------------------- |
| Extension                   | A registered part of the app that adds UI or behavior.                                    | `page:catalog`                               |
| Extension blueprint         | A template for creating an extension. It sets the extension's type, inputs, and defaults. | `PageBlueprint`, `FormFieldBlueprint`        |
| Extension input or slot     | A named place where a page accepts a certain type of UI.                                  | `createExtensionInput`                       |
| Page                        | UI at a route, often reached through navigation.                                          | Catalog or Software Templates                |
| Sub-page                    | A child page, often shown as a tab inside its parent.                                     | Tasks in Software Templates                  |
| Entity tab, card, or action | UI added to one Catalog entity's detail page.                                             | A quality tab, overview card, or menu action |
| Surface                     | The part of a workflow that users can see and use.                                        | A page or review workbench inside one tab    |
| Stock or built-in           | Provided and maintained by Backstage or RHDH.                                             | The Catalog page or a Backstage UI button    |
| Primitive                   | A small, reusable UI component.                                                           | A Backstage UI button or table               |
| Domain-specific UI          | UI built for a particular product task.                                                   | An execution environment base-image picker   |
| Platform workaround         | UI we maintain because the platform is missing a feature we need.                         | A page override that adds an extension input |
