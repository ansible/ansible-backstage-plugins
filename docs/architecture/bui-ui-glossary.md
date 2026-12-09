# Portal UI glossary

Use these terms in [UI decision records](bui-ui-decision-tree.md). Developers
and coding agents can use the code names to find the corresponding constructs.

## Backstage and the Portal

| Term                             | Meaning                                                                                                                                                                     | Code or configuration                                                         |
| -------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| Backstage                        | The upstream framework for composing apps, with shared plugins and UI components.                                                                                           | `@backstage/*`                                                                |
| Red Hat Developer Hub (RHDH)     | The product that packages Backstage, selects plugin versions, and supplies its own theme and app defaults. It can ship both Backstage UI and Material UI.                   | Host dependencies, app configuration, and dynamic plugin manifests            |
| Automation Portal                | The Ansible experience composed on the host, including plugin contributions and Portal workflows.                                                                           | `@ansible/*`                                                                  |
| New frontend system (NFS)        | Backstage's extension-based way of composing a frontend app.                                                                                                                | `createApp`, `createFrontendPlugin`, `createFrontendModule`, `app.extensions` |
| Legacy mount-point configuration | RHDH configuration that places a plugin's exported React component in a named location, such as a tab on an entity page, using the older frontend wiring mechanism.         | `dynamicPlugins.frontend.<plugin>.mountPoints`                                |
| Registration and wiring          | Registration makes an extension known to the app. Wiring connects it to the intended input. An installed package can still need these steps and configuration to enable it. | `features`, `app.packages`, `app.extensions`, `attachTo`                      |

## Composition and rendering

| Term                        | Meaning                                                                      | Example                                      |
| --------------------------- | ---------------------------------------------------------------------------- | -------------------------------------------- |
| Extension                   | A registered unit of frontend behavior or content.                           | `page:catalog`                               |
| Extension blueprint         | A factory that standardizes how a type of extension is declared.             | `PageBlueprint`, `FormFieldBlueprint`        |
| Extension input or slot     | A place where an owning extension accepts contributions of a declared type.  | `createExtensionInput`                       |
| Page                        | UI at a route, often reachable from navigation.                              | Catalog or Software Templates                |
| Sub-page                    | A routed child of a page, often displayed as a tab in the parent.            | Tasks in Software Templates                  |
| Entity tab, card, or action | A contribution to the detail page of a specific catalog entity.              | A quality tab, overview card, or menu action |
| Surface                     | The user-visible part of a workflow being evaluated.                         | A page or a review workbench inside one tab  |
| Stock                       | Supplied and maintained by the host or an upstream package.                  | The Catalog page or a Backstage UI button    |
| Primitive                   | A reusable UI building block.                                                | A Backstage UI button or table               |
| Domain-specific UI          | UI whose behavior serves a product-specific job.                             | An execution environment base-image picker   |
| Platform workaround         | UI we maintain because the host lacks a capability we could otherwise reuse. | A page override to add an extension input    |
