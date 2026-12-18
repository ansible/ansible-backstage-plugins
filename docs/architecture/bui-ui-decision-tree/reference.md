# Portal UI implementation reference

**Supporting reference for the [UI decision tree](../bui-ui-decision-tree.md).**
Use this page when you need to check app configuration,
installed versions, page inputs, or available UI components. See the
[glossary](glossary.md) for terms and the
[detailed decision model](details.md) for rationale and examples.

## Find the pages and components your RHDH app supports

1. Open the running app and try the route, tab, or form. Check app settings and
   registered features to see what the app enables.
2. For a page or sub-page, read its extension definition. Check its settings
   schema, accepted inputs, and loader (the code that creates its content). Use
   the app or package manifest, or the lockfile, to find the installed versions.
3. For a component, see the [Backstage UI docs](https://ui.backstage.io/) and [Storybook](https://backstage.io/storybook). You can customize Backstage UI components that use [Backstage UI tokens](https://ui.backstage.io/tokens). RHDH brands BUI through token CSS and component overrides; the `--portal-*` variables in the [Portal theme guide](../../next/portal-sdk-design-tokens.md) are derived from the MUI palette and do not configure BUI’s `--bui-*` tokens by themselves. App styling still uses a separate MUI theme for existing components. Check the target release for the theme module, that BUI styles are loaded, and that light/dark behavior is correct. This is distinct from RHDH’s internal use of PatternFly design tokens — importing PatternFly React components into Portal plugins is not supported (see Appendix B and [`1.D`](glossary.md#vocabulary-d)). Backstage and RHDH pages can also use Material UI (MUI), which has its own theme.

## Choose how to add the UI

For Portal-owned inputs, use the [Portal plugin author guide](../../next/portal-sdk-plugin-author-guide.md)
and [NFS composition guide](../../next/portal-sdk-nfs-composition.md). For
Backstage-owned inputs, see the [Backstage extension blueprint docs](https://backstage.io/docs/frontend-system/building-plugins/common-extension-blueprints/).
For older RHDH plugins, see the [dynamic plugin compatibility notes](../../next/portal-sdk-rhdh-dynamic-plugin.md).

When reviewing a change, check what the loader displays and which extension
owns the route. For an override, compare the old and new IDs, route references,
and inputs. A replacement page can lose inputs if it does not declare them.
If a page supports sub-pages, check that its loader displays them or uses the
blueprint's default behavior.

## Find a missing capability

| Check                    | What you find                                                     | Where to fix it                                                      |
| ------------------------ | ----------------------------------------------------------------- | -------------------------------------------------------------------- |
| Registration             | The package has the feature, but the app does not enable it.      | App setup or deployment settings                                     |
| Version too old          | A newer package has the feature; the installed version does not.  | Upgrade to an RHDH release that includes the feature                 |
| Missing extension input  | The page can show UI but has no input for this type of component. | The repository that owns the page                                    |
| Missing shared component | Existing Backstage UI cannot provide this general behavior.       | Backstage UI for a reusable component, or the theme owner for styles |

To tell a platform workaround from domain-specific UI, ask whether the same UI
would help with an unrelated task. For a workaround, track the issue and write
down how to remove it. On each supported RHDH release, check that the new
platform feature supports the workflow before removing the workaround.

## Related examples

- **Finding execution environment templates.** A separate Create list and a
  filter on the Software Templates page solve different problems. Check the
  deployed plugin settings. Confirm whether the filter applies to everyone or
  only to users who arrive from the execution environments page. The
  [form-field decision](details.md#execution-environment-form-fields)
  applies after a user selects a template.
- **APME findings and proposed fixes.** The custom workbench handles findings,
  diffs, and approvals. Assess the rest of the workflow separately, including
  navigation and form fields. The workbench owner should handle a missing input
  for a Portal action beside the pull request link.
- **Catalog lists.** Collections, execution environments, and repositories can
  share list components while keeping their own columns and actions. Track the
  [Catalog columns and actions request](https://github.com/backstage/backstage/issues/33438)
  and [sub-page rendering issue](https://github.com/backstage/backstage/issues/36767).
  When a supported RHDH release can provide the needed filters, columns,
  actions, and tabs, check that existing routes and bookmarks still work.
