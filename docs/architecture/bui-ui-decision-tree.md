# UI Customization Decision Rubric

> **Status:** Draft for review · **Scope:** Choosing and recording UI changes for the Automation Portal on RHDH 2.1 and later.

Use the checklist below to choose a UI customization. Supporting references explain the [decision model and examples](bui-ui-decision-tree/details.md), define terms in the [glossary](bui-ui-decision-tree/glossary.md), and show what to check in a running RHDH app in the [implementation reference](bui-ui-decision-tree/reference.md).

## Decision tree

1. **Describe the task.**

   - [ ] State the user’s goal in one sentence.
   - [ ] Name the starting page, link, or button.
   - [ ] List the pages and forms the user visits, in order.
   - [ ] Name the target RHDH release.
   - [ ] Ask the UX reviewer to confirm the route and handoffs let the user complete the task.

   See [journey decomposition](bui-ui-decision-tree/details.md#journey-decomposition).

2. **Choose where the work belongs.**

   - [ ] For each step, name the Portal screen where the user does it. Write “none” if no screen exists.
   - [ ] Mark steps that need a new or changed page.
   - [ ] If every step is “none,” stop and ask Plugin Factory whether the workflow belongs in the Portal. See [Gate 0](bui-ui-decision-tree/details.md#decision-gates). This does not approve a plugin.
   - [ ] If Plugin Factory accepts the workflow, use [ADR-016](../adrs/common/016-plugin-factory-template-vs-plugin.md#decision) to choose a software template, an existing plugin, or a new plugin.
   - [ ] If the change adds no UI, name and assess the screen users rely on to see its results.

3. **Check reuse levels L0–L3 in order.**

   - [ ] At each level, ask UX whether it meets the goal. Ask engineering whether the target release supports its required settings, page input, or component.
   - [ ] Record UX and engineering answers as Yes, No, or Not sure. For each No, link evidence; for each Not sure, list what to verify.
   - [ ] Check L0–L3 in order. Resolve lower-level Not sure results before recommending a higher level; explain any check you cannot complete.
   - [ ] Choose the lowest level marked Yes by UX and by engineering.

4. **Find the blocker if no level from L0–L3 passes.**

   - [ ] Check app configuration and migration status. If the feature is disabled or migration is incomplete, fix it and repeat step 3.
   - [ ] Check installed package versions. If the target release lacks the capability, name a release that adds it or state that the team will wait.
   - [ ] Check the owning page’s declared extension inputs. If an input is missing, name the page owner and file a request.
   - [ ] Search Backstage UI for a component with the needed behavior. If none exists, use the gap definitions to choose whether to request a platform component or build product-specific UI.
   - [ ] For a temporary workaround, name its owner, tracking issue, and the release or change that will trigger removal.

   Use the [gap guide](bui-ui-decision-tree/reference.md#find-a-missing-capability) to find where to request a fix. The [gap definitions](bui-ui-decision-tree/details.md#gap-classification) explain how to classify each blocker.

5. **Set the proposed level.**

   - [ ] Name the proposed route (page or tab) and navigation. List the UI components and behavior the team will maintain.
   - [ ] Use the level table below to score the proposal. If it spans levels, record the highest level required.
   - [ ] Treat the score as a maintenance level; it does not rate user experience or approve the proposal.

6. **Record the decision in an ADR.**

   - [ ] Record the user goal, starting point, and target RHDH release.
   - [ ] For each L0–L3 level checked, record the UX and engineering answers; link evidence for each No.
   - [ ] Record the selected level, proposed route, how the app loads the UI, and what the user sees.
   - [ ] Name the UI owner and release checks for each supported RHDH release.
   - [ ] List routes, links, templates, and user tasks affected if the UI is removed.
   - [ ] For each gap or workaround, name its owner, next action, issue or target release, and the check that closes or removes it.

   Use the [ADR format](#adr-format) and follow the [repository’s ADR guidance](../adrs/host/006-sdlc-document-structure.md).

### Reuse levels

| Level | Choose this when                                                                 | What the team maintains                   |
| ----- | -------------------------------------------------------------------------------- | ----------------------------------------- |
| L0    | Existing settings or metadata can deliver the needed behavior.                   | Configuration and metadata.               |
| L1    | A built-in page supports the full task and its navigation.                       | Settings that enable the page.            |
| L2    | A built-in sub-page or supported component swap provides the needed UI.          | The swapped component, if any.            |
| L3    | The existing page declares an input for the tab, card, field, action, or widget. | The contribution and its release checks.  |
| L4    | A new page is needed, and built-in components can provide the UI.                | The page, route, navigation, and tests.   |
| L5    | The page or region needs custom visuals or behavior.                             | The custom UI and its tests.              |
| L6    | The feature needs a new frontend plugin.                                         | Plugin packaging, delivery, and upgrades. |

The [detailed reuse guidance](bui-ui-decision-tree/details.md#reuse-levels) explains each level and its carrying cost.

## ADR format

Use this template to record the checklist results and evidence in an ADR.
Keep working drafts in the team’s private SDLC repository. After approval,
publish the canonical ADR under `docs/adrs/{common,third-party,host}/` in this repository and update the
[ADR index](../adrs/index.md). [ADR-006](../adrs/host/006-sdlc-document-structure.md)
explains the two locations.

```markdown
# ADR-NNN: [Decision title]

**Audience:** `[common | host | third-party]` — see [ADR index](../adrs/index.md).
**Status:** Proposed
**Date:** YYYY-MM-DD
**Deciders:** [Decision-makers]
**Scope:** [Feature, user workflow, or component]

## Context

- **User goal:** [One sentence]
- **Starting point:** [Page, link, or button]
- **User journey:** [Pages, forms, and handoffs in order]
- **Target RHDH release:** [Release]
- **Portal screen for each journey step:** [Screen for each step, or “none”]
- **New or changed pages:** [Steps or pages that need a change]
- **Result screen for a backend-only change:** [Screen users rely on to see its results]
- **UX review:** [Reviewer and confirmation that the route and handoffs support the task]
- **Plugin Factory intake, if every step is “none”:** [Decision and reference; approval to include the workflow does not approve a plugin]

## Alternatives Considered

Check L0–L3 in order. Record Yes, No, or Not sure for each UX and engineering check. Link evidence for each No and state what remains to verify for each Not sure. If a lower level remains unchecked, explain why and keep the recommendation provisional.

| Level | Option                             | UX: meets the goal?   | Engineering: supported in target release? | Evidence or unresolved check |
| ----- | ---------------------------------- | --------------------- | ----------------------------------------- | ---------------------------- |
| L0    | Change configuration               | [Yes / No / Not sure] | [Yes / No / Not sure]                     | [Evidence or check]          |
| L1    | Reuse a built-in page              | [Yes / No / Not sure] | [Yes / No / Not sure]                     | [Evidence or check]          |
| L2    | Reuse a sub-page or replace a part | [Yes / No / Not sure] | [Yes / No / Not sure]                     | [Evidence or check]          |
| L3    | Add UI to an existing page         | [Yes / No / Not sure] | [Yes / No / Not sure]                     | [Evidence or check]          |

## Decision

- **Lowest passing reuse level:** [L0–L3, or none]
- **Proposed maintenance level:** [L0–L6; if the proposal spans levels, use the highest]
- **Plugin delivery, if applicable:** [Software template / existing plugin / new plugin; see ADR-016]
- **Proposed route and navigation:** [Existing page, tab, or new page and how users reach it]
- **UI the team will maintain:** [Components and behavior]
- **Registration and rendering:** [How the app enables the UI and what users see]

## Consequences

- **UI owner:** [Team]
- **Release checks:** [What to retest on each supported RHDH release]
- **Removal impact:** [Routes, links, templates, or user tasks affected]
- **Accepted cost or limitation:** [Trade-off]

### Gap and follow-up

- **Gap:** [Configuration or migration / target-release version / missing page input / missing component / product-specific behavior / none]
- **Owner:** [Team]
- **Next action:** [Enable or fix / request / wait / workaround / build product-specific UI]
- **Tracking issue or target release:** [Reference]
- **Completion or removal check:** [Test or change that closes the gap or removes the workaround]

## Related

- [Related ADRs, or None]
```

## More detail

- [UI glossary](bui-ui-decision-tree/glossary.md)
- [Portal UI implementation reference](bui-ui-decision-tree/reference.md)
- [Detailed decision model and examples](bui-ui-decision-tree/details.md)
- [ADR-006: SDLC document structure](../adrs/host/006-sdlc-document-structure.md)
