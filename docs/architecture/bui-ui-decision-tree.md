# Automation Portal UI Customization Decision Rubric

> **Status:** Draft for review · **Scope:** Choosing and recording UI changes for the Automation Portal on RHDH 2.1 and later.

Use this short path first. The [detailed decision model and examples](bui-ui-decision-tree-details.md) explain the reasoning. The [UI glossary](bui-ui-glossary.md) defines the terms. The [implementation reference](bui-ui-reference.md) shows where to check a running RHDH app and its code.

## Decision tree

<div id="decision-steps"></div>

1. **Describe the task.**

   - [ ] Write what the user needs to do.
   - [ ] Name where the user starts.
   - [ ] List the pages or forms the user follows.
   - [ ] Name the target RHDH release.
   - [ ] Ask UX to check the route and handoffs.

   See [journey decomposition](bui-ui-decision-tree-details.md#journey-decomposition).

2. **Choose where the work belongs.**

   - [ ] Match each step to an existing Portal screen, if one fits.
   - [ ] Mark which steps need new UI.
   - [ ] If no Portal screen fits, stop and ask Plugin Factory whether the workflow should exist. This is a product decision, not approval to build a plugin. See [Gate 0](bui-ui-decision-tree-details.md#decision-gates).
   - [ ] If the work is accepted, use [ADR-016](../adrs/common/016-plugin-factory-template-vs-plugin.md#decision) to choose a software template, extend an existing plugin, or build a new plugin.
   - [ ] If the change is backend-only, assess the UI that shows its results.

3. **Check reuse levels L0–L3 in order.**

   - [ ] Ask UX whether each option meets the user’s goal.
   - [ ] Ask engineering whether each option works in the target release.
   - [ ] Record each answer and what you checked.
   - [ ] Resolve unknown or failed lower levels before choosing a higher level.
   - [ ] Choose the first level that meets the user’s goal and works in the target RHDH release.

4. **Find the blocker if no level passes.**

   - [ ] Check that the feature is enabled and its migration is complete.
   - [ ] Check that the target release includes the feature.
   - [ ] Check that the page accepts the UI you need.
   - [ ] Check whether a built-in component can provide it.
   - [ ] Name the owning team and decide whether to wait, use a temporary workaround, or build product-specific UI.

   Use the [gap guide](bui-ui-reference.md#find-a-missing-capability) to find where to request a fix. The [gap definitions](bui-ui-decision-tree-details.md#gap-classification) explain each blocker.

5. **Set the proposed level.**

   - [ ] Record the user journey separately from the UI you will build.
   - [ ] Use the highest level that applies: a new page from built-in components is L4; custom UI is L5; a new frontend plugin is L6.
   - [ ] Treat the score as a maintenance level, not a quality rating or approval.

   The table below explains what each level means and what the team maintains. See the [detailed reuse guidance](bui-ui-decision-tree-details.md#reuse-levels) for the carrying cost.

6. **Record the decision in an ADR.**

   - [ ] Record the user goal, starting point, and target release.
   - [ ] List the options you checked and why each one failed.
   - [ ] State the decision and how the app will show the UI.
   - [ ] Name the UI owner and what to retest on each supported release.
   - [ ] Record the cost of removing the UI and any gap or follow-up.

   Use the [ADR format](#adr-format) and follow the [repository’s ADR guidance](../adrs/host/006-sdlc-document-structure.md).

### Reuse levels

| Level | Choose this when                                                 | What the team maintains                              |
| ----- | ---------------------------------------------------------------- | ---------------------------------------------------- |
| L0    | Configuration or metadata can do the job.                        | Configuration only.                                  |
| L1    | A built-in page and its navigation fit the task.                 | Configuration that enables the page.                 |
| L2    | A built-in sub-page or supported component swap fits.            | The swapped component, if any.                       |
| L3    | The existing page accepts a tab, card, field, action, or widget. | The contribution, checked on each supported release. |
| L4    | The task needs a new page made from built-in components.         | The page, route, navigation, and tests.              |
| L5    | The page needs custom visuals or interactions.                   | The custom UI and its tests.                         |
| L6    | The work needs a new frontend plugin.                            | The UI, packaging, delivery, and upgrades.           |

The [detailed reuse guidance](bui-ui-decision-tree-details.md#reuse-levels) explains each level and its carrying cost.

## Assessment wizard

<div id="ui-decision-rubric"></div>

Use the wizard to compare the proposed level with the lowest reuse level that
meets the user’s needs. It runs in this page and drafts Markdown in the ADR
format below. It does not save or submit answers.

## ADR format

The wizard creates a draft, not an approved ADR. Keep working drafts in the
team’s private SDLC repository. After approval, publish the canonical ADR under `docs/adrs/{common,third-party,host}/` in this repository and update the
[ADR index](../adrs/index.md). [ADR-006](../adrs/host/006-sdlc-document-structure.md)
explains the two locations.

```markdown
# ADR-NNN: [Decision title]

**Audience:** [common | host | third-party]
**Status:** Proposed
**Date:** YYYY-MM-DD
**Deciders:** [Decision-makers]

## Context

[User goal, starting point, pages and forms, handoffs, and target RHDH release]

## Alternatives Considered

[Reuse levels checked, why they did not work, and evidence]

## Decision

[Recommendation, proposed UI, how the app enables it, and what it displays]

## Consequences

[UI owner, UI to maintain, release retests, removal impact, accepted cost]

### Gap and follow-up

[Gap, owner, next action, tracking reference, completion or removal check]

## Related

[Related ADRs, if applicable]
```

## More detail

- [UI glossary](bui-ui-glossary.md)
- [Portal UI implementation reference](bui-ui-reference.md)
- [Detailed decision model and examples](bui-ui-decision-tree-details.md)
- [ADR-006: SDLC document structure](../adrs/host/006-sdlc-document-structure.md)
