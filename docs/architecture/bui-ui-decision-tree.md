# Automation Portal UI Customization Decision Rubric

> **Status:** Draft for review · **Scope:** Choosing and recording UI changes for the Automation Portal on RHDH 2.1 and later.

Use the checklist below to choose a UI customization. Supporting references explain the [decision model and examples](bui-ui-decision-tree/details.md), define terms in the [glossary](bui-ui-decision-tree/glossary.md), and show what to check in a running RHDH app in the [implementation reference](bui-ui-decision-tree/reference.md).

## Decision tree

<div id="decision-steps"></div>

1. **Describe the task.**

   - [ ] Write the user’s goal in one sentence.
   - [ ] Name the page, link, or button the user uses to start.
   - [ ] List every page and form the user uses, in order.
   - [ ] Name the target RHDH release.
   - [ ] Ask the user-experience (UX) reviewer to confirm the route and handoffs let users complete the task.

   See [journey decomposition](bui-ui-decision-tree/details.md#journey-decomposition).

2. **Choose where the work belongs.**

   - [ ] For each step, name the existing Portal screen where the user would do it. Write “none” if there is no existing screen for that step.
   - [ ] Mark each step that needs a new page or a change to an existing page.
   - [ ] If you wrote “none” for every step, stop choosing a UI level and ask Plugin Factory whether this workflow should be part of the Portal. See [Gate 0](bui-ui-decision-tree/details.md#decision-gates). This product decision does not approve a plugin.
   - [ ] If Plugin Factory agrees the workflow should be in the Portal, use [ADR-016](../adrs/common/016-plugin-factory-template-vs-plugin.md#decision) to choose a software template, an addition to an existing plugin, or a new plugin.
   - [ ] If the code change adds no UI, name the screen users rely on to see its results and assess that screen separately.

3. **Check reuse levels L0–L3 in order.**

   - [ ] For each level, ask UX: can the user complete the stated task with this option?
   - [ ] Ask engineering to confirm the target RHDH release supports the settings, page input, or component this option needs.
   - [ ] Record the UX and engineering answers as Yes, No, or Not sure. Link evidence for each No. For each Not sure, write what you still need to check.
   - [ ] Check every lower-numbered level before choosing a higher one. Gather evidence for each Not sure or record why you cannot check it; keep the recommendation provisional until then.
   - [ ] Choose the lowest level marked Yes for meeting the user’s goal and Yes for working in the target RHDH release.

4. **Find the blocker if no level from L0–L3 passes.**

   - [ ] Check app configuration and migration status. If the feature is disabled or migration is incomplete, fix it and repeat step 3.
   - [ ] Check installed package versions. If the target release lacks the capability, name the release that adds it or record that the team will wait for it.
   - [ ] Read the owning page’s declared extension inputs. If the needed input is missing, name the page owner and file a request.
   - [ ] Search Backstage UI for a component that provides the needed behavior. If none exists, use the gap definitions to decide whether to request a platform component or build product-specific UI.
   - [ ] For a temporary workaround, name its owner, link the tracking issue, and state what release or change will trigger its removal.

   Use the [gap guide](bui-ui-decision-tree/reference.md#find-a-missing-capability) to find where to request a fix. The [gap definitions](bui-ui-decision-tree/details.md#gap-classification) explain how to classify each blocker.

5. **Set the proposed level.**

   - [ ] Name the proposed route (existing page, tab, or new page) and navigation. Then list the UI components or behavior the team will own.
   - [ ] Use the level table after this checklist. If the proposal uses more than one level, record the highest-numbered level it needs.
   - [ ] Treat the score as a maintenance level. It does not rate the user experience or approve the proposal.

6. **Record the decision in an ADR.**

   - [ ] Record the user goal, starting page, and target RHDH release.
   - [ ] List each L0–L3 level checked, its Yes, No, or Not sure result, and evidence for each No.
   - [ ] State the selected level, proposed route, how the app loads the UI, and what the user will see.
   - [ ] Name the UI owner and the checks to run on each supported RHDH release.
   - [ ] Name the routes, links, templates, or user tasks that will be affected if the UI is removed.
   - [ ] For each gap or workaround, name the owner, next action, issue or target release, and the test or change that closes it or removes the workaround.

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

- [UI glossary](bui-ui-decision-tree/glossary.md)
- [Portal UI implementation reference](bui-ui-decision-tree/reference.md)
- [Detailed decision model and examples](bui-ui-decision-tree/details.md)
- [ADR-006: SDLC document structure](../adrs/host/006-sdlc-document-structure.md)
