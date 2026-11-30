# 2537 header options: discussion and decision record

**Status:** engineering recommendation for discussion/sign-off, 30 November 2026. Nilashish supports stock/hybrid with documented trade-offs. UX/product acceptance of the specific differences is pending. RHDH theme validation is **blocked by the local harness setup**, not completed.

## The decision in simple terms

Backstage already places titles, breadcrumbs, tabs and actions differently on different page types. Accepting those existing arrangements does not itself add code. Making all arrangements identical can require replacing parts and reconnecting their actions.

We recommend retaining stock/hybrid arrangements where adequate. This accepts recorded placement differences to avoid replacements solely for visual uniformity. It does **not** mean ignoring confusing navigation or missing actions. Ran wants consistency; agreement to a narrower family of stock patterns must be explicit, not presumed by engineering.

The common BUI arrangement is a valid alternative if its experience benefit justifies the additional code. Our clearest source-backed saving for stock/hybrid is on Details; Templates/catalog proofs do not demonstrate a universal cost difference. We have not measured implementation hours or proven superior usability for either choice.

## Actual ladder levels and maintenance

- **Templates:** both unified proofs replace `PageLayout` (L2) AND replace the list composition (L4). The latter is a screenshot experiment, not a cost inherent in retaining a stock header. Keep the stock list in delivery where adequate. The `lowcost` comparison retains the list but has an L2 layout swap and an L3 Sync action contribution.
- **Git catalog:** Portal owns the catalog composition (L4), independently of the header appearance. The proof's shared layout swap is L2; that does not reduce the complete page to L2.
- **Details hybrid:** retains the stock entity header/menu, with the proof's extra plugin heading via an L2 layout swap and an L3 source-link action contribution.
- **Details common BUI:** additionally swaps the entity header (L2) and uses `StockEntityActionsBridge` to render the original menu actions inside BUI. Portal owns that adapter and its action-contract/upgrade tests. Replacing a nested header is not automatically a new L4 page.

Levels are not effort scores and are not added together. Both options can include L2 work yet require different amounts of code. The prototype name `unified-hybrid` does not make it untouched stock: both modes render our layout code using `Header`/`PluginHeader` from `@backstage/ui`. It is not evidence that these experiments reproduce RHDH's actual application implementation.

## The trade-off to settle

**Stock/hybrid:** retain more upstream header/menu behaviour, especially on Details; accept different title, breadcrumb, tab and button positions across page types. Portal still owns its required layout swaps/contributions.

**Common BUI:** a more uniform arrangement; Portal owns the replacements and wiring needed to impose it, including the additional Details adapter. It is not proven to have better UX or to cost only a small amount more.

Proposed decision: accept the documented stock differences unless a specific difference breaks the agreed experience. If identical placement is required, record the UX reason and explicitly accept the additional ownership. Choosing the header does not decide whether the body is a stock Templates list, stock entity content or an owned BUI catalog.

## Screenshots: historical local-app evidence, NOT RHDH theme acceptance

These captures were inspected and recovered from the November 27 development-app experiments. They show different arrangements, not a fresh run of this branch. The later source contains spacing/filter/menu fixes not reflected in every earlier capture. Data, README loading and menu-open states differ: compare headers, not those incidental states. Owner filters visible in older captures are not the later filter recommendation. No credentials are included.

### Templates — stock/hybrid-style arrangement

![Historical local Templates hybrid arrangement](templates-hybrid.png)

### Templates — common BUI arrangement

![Historical local Templates common BUI arrangement](templates-bui.png)

### Git catalog — stock/hybrid-style arrangement

This earlier comparison uses the MUI-based body and predates spacing/filter fixes. It isolates the header arrangement; it is not the proposed final catalog body.

![Historical local catalog hybrid arrangement](catalog-hybrid.png)

### Git catalog — common BUI arrangement

Same earlier body comparison; no claim that its older filters are the accepted final set.

![Historical local catalog BUI arrangement](catalog-bui.png)

### Details — retained stock entity header/menu

The stock menu is open and the README is still loading in this capture. Neither establishes successful action execution or a README defect.

![Historical local Details stock header and menu](details-hybrid.png)

### Details — replacement BUI entity header

![Historical local Details compact BUI header](details-bui.png)

### Later BUI catalog body with the hybrid-style header

This later November 27 local capture shows the All/Starred, Source and Tags arrangement and improved spacing. It remains development-app evidence.

![Later local BUI catalog body](catalog-bui-body.png)

## Evidence locations and remaining checks

Implementation: `workspaces/content-development/plugins/portal-scaffolder/src/evaluation/` (`UnifiedHeaderProof`, `StockEntityActionsBridge`, `ScreenshotTemplatesList`, `HeaderComparison`, `StockCatalogProof`, `BuiCatalogBodyProof`). Shared body: `workspaces/portal-core/plugins/portal-plugin-sdk/src/components/PortalCatalogBody/`.

App and opt-in dynamic discovery consume the same evaluation entry point. See [the handoff runbook](../../2537-ui-evaluation-handoff.md). New packaging has not been verified in RHDH. The reference captures predate this packaging change.

Required host evidence: exact RHDH image/digest and plugin commit, all six header combinations, light/dark/narrow rendering, complete action inventory with permissions, menu/keyboard behaviour and truthful backend states. Record theme failures with a minimal reproducer; investigate ownership before filing confirmed host-theme defects on the RHDH board. Do not assume every mismatch is a host bug.

## Sign-off record

- Engineering recommendation: stock/hybrid; Nilashish supports it in the supplied November 30 Slack thread.
- Ran/UX accepted differences: pending.
- Craig/product trade-off acceptance: pending where needed.
- RHDH validation and defect links: pending/blocked.
- Final decision, reviewers and date: to be entered after discussion; this document does not record consent not yet given.

References: [SDP #1915](https://github.com/ansible/handbook/pull/1915), [Brad's decision tree #1077](https://github.com/ansible/ansible-backstage-plugins/pull/1077), [Foundational Work AAP-100618](https://redhat.atlassian.net/browse/AAP-100618).
