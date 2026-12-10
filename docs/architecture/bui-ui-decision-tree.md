# Automation Portal UI Customization Decision Rubric

> **Status:** Draft for review · **Scope:** Choosing and recording UI changes for the Automation Portal on RHDH 2.1 and later.

Use this short path first. The [detailed decision model and examples](bui-ui-decision-tree-details.md) explain the reasoning. The [UI glossary](bui-ui-glossary.md) defines the terms. The [implementation reference](bui-ui-reference.md) shows where to check a running RHDH app and its code.

## Decision tree

<div id="decision-steps"></div>

1. **Describe the task.** State what the user needs to do, where they start, which pages or forms they use, and the target RHDH release. Ask UX to review the route and handoffs. See [journey decomposition](bui-ui-decision-tree-details.md#journey-decomposition).
2. **Check who owns the workflow.** If an existing Portal screen fits every step, assess changes to that screen. If only some steps fit, assess each part. If no screen fits, ask Plugin Factory to review the new workflow. For backend-only work, assess the UI that shows its results.
3. **Try reuse levels L0–L3 in order.** For each level, ask UX whether it meets the user’s goal and engineering whether it works in the target release. Choose the first level that passes both checks. Record what you checked and why each level failed. If an earlier level is still unknown, resolve it before you finalize a higher level.
4. **If none passes, find the blocker.** Check whether the feature is enabled, whether the release includes it, whether the page accepts the UI, and whether a built-in component can provide it. The [gap guide](bui-ui-reference.md#find-a-missing-capability) shows where to request a fix. The detailed [gap classification](bui-ui-decision-tree-details.md#gap-classification) explains when to wait, work around a gap, or build product-specific UI.
5. **Set the proposed level.** Record the user journey and the UI separately. A new page made from built-in components is L4. Custom UI is L5. A new frontend plugin is L6. The score is a maintenance level, not a quality rating or approval. It describes the work the team must maintain.
6. **Record the decision.** Use an ADR to capture the goal, target release, options checked, decision, owner, release retest plan, removal impact, and any gap or follow-up. See the [ADR format](#adr-format) and the [repository’s ADR guidance](../adrs/host/006-sdlc-document-structure.md).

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
