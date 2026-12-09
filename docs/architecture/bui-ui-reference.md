# Portal UI implementation reference

Use the [decision tree](bui-ui-decision-tree.md) to choose an approach and the
[glossary](bui-ui-glossary.md) for terms used here.

## Find the surfaces and components your host supports

1. Start with the running app. Walk the existing route, tab, or form. Check
   both app configuration and statically registered features to see which
   extensions the host enables.
2. For a page or sub-page, read the installed plugin's extension declaration.
   Verify its configuration schema, declared inputs, and loader. Use the host
   and package manifests or lockfile to identify the versions to inspect.
3. For a component, browse the [Backstage UI documentation](https://ui.backstage.io/)
   and [storybook](https://backstage.io/storybook). Backstage UI components can
   be customized wherever their styles use
   [Backstage UI tokens](https://ui.backstage.io/tokens). See the
   [Portal theme guidance](../next/portal-sdk-design-tokens.md) for app styling.
   Existing Backstage and RHDH surfaces can also render Material UI (MUI),
   whose components follow their own theme.

## Choose the attachment mechanism

Use the [Portal plugin author guide](../next/portal-sdk-plugin-author-guide.md)
and [NFS composition guide](../next/portal-sdk-nfs-composition.md) for
Portal-owned inputs. For Backstage-owned inputs, see the
[Backstage extension blueprint reference](https://backstage.io/docs/frontend-system/building-plugins/common-extension-blueprints/).
For an older RHDH integration, see the
[dynamic plugin compatibility notes](../next/portal-sdk-rhdh-dynamic-plugin.md).

In review, check what the loader renders and which extension owns the route.
For an override, compare the original and replacement IDs, route references,
and inputs. Re-declaring a page can drop inputs if the replacement leaves them
out. For a page that accepts sub-pages, verify that its loader renders them or
that it uses the blueprint's default rendering.

## Diagnose a missing capability

| Check             | What you find                                                                                       | Where to fix it                                                             |
| ----------------- | --------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| Wiring            | The installed package supplies the feature, but the app has yet to register or enable it.           | App composition or deployment configuration                                 |
| Version lag       | A newer upstream package supplies the feature. The installed package predates it.                   | Host upgrade or RHDH product stream                                         |
| Missing slot      | The page can host the experience, but its extension does not accept that contribution.              | The repository that owns the extension                                      |
| Missing primitive | Backstage UI components, composition, and theme tokens cannot express the general-purpose behavior. | Backstage UI for a reusable component, or the theme owner for a theme issue |

To distinguish a platform workaround from domain-specific UI, ask whether the
same component would serve an unrelated domain. For a platform workaround,
record the issue and removal check. At each supported host release, verify
that the new capability preserves the workflow before retiring local code.

## Related design cases

- **Execution environment template discovery.** The original review compared a
  dedicated Create list with the stock Software Templates page. Grouping
  templates and filtering the page change different things. Check the
  deployed plugin schema and whether a filter applies to all visitors or only
  to users arriving from the execution environments page. The
  [form-field decision](bui-ui-decision-tree.md#worked-example-for-naming-an-execution-environment-in-a-template-form)
  applies after template selection.
- **APME findings and proposed fixes.** The bespoke workbench covers findings,
  diffs, and approvals. Assess the rest of the workflow, including navigation
  and form fields, on its own. A missing input for a Portal action next to the
  pull-request link belongs with the workbench owner.
- **Catalog lists.** Collections, execution environments, and repositories can
  share list scaffolding while retaining domain columns and actions. Track the
  [Catalog columns and actions request](https://github.com/backstage/backstage/issues/33438)
  and [sub-page rendering issue](https://github.com/backstage/backstage/issues/36767).
  Reassess the local lists once the supported host can reproduce their filters,
  columns, actions, and tabs. Check migration of existing routes and bookmarks.
