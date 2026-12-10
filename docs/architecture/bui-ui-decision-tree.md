# UI Customization Decision Rubric

> **Status:** Draft for review · **Program:** Automation Portal UI adoption · **Audience:** Plugin developers, UX, and engineering leads · **Scope:** Choosing when to configure, reuse, compose, or build UI for the Automation Portal on RHDH 2.1 and later with Backstage’s new frontend system.

Use this checklist to choose the smallest UI change that meets the user’s goal. Supporting references explain the [decision model and examples](bui-ui-decision-tree/details.md), define terms in the [glossary](bui-ui-decision-tree/glossary.md), and show what to check in a running RHDH app in the [implementation reference](bui-ui-decision-tree/reference.md).

## Decision tree

1. **Context**

   - [ ] Record the user goal, starting point, required actions and forms, target RHDH release, product goal, and why the work is in scope.
   - [ ] Ask UX to confirm that users can complete the task in the listed order.
   - [ ] For each step, name its Portal screen or write “none.” Mark new or changed pages. Record navigation labels, entry point, and UX cost to add or remove the navigation.
   - [ ] For backend-only changes, name the screen where users see the result.
   - [ ] If every step maps to “none,” ask the Portal product manager whether the work is in scope or should go to [Plugin Factory intake](bui-ui-decision-tree/glossary.md#plugin-factory-intake). Record the decision, any referral, and the Portal team’s [Propose/Review outcome](../adrs/common/016-plugin-factory-template-vs-plugin.md#verification); link the record. See [Gate 0](bui-ui-decision-tree/details.md#decision-gates).

   See [journey decomposition](bui-ui-decision-tree/details.md#journey-decomposition).

2. **Alternatives Considered**

   | Level | Choose when                                     |
   | ----- | ----------------------------------------------- |
   | L0    | Configuration or metadata supplies the behavior |
   | L1    | A built-in page supports the full task          |
   | L2    | A built-in sub-page or component swap fits      |
   | L3    | An existing page has the needed extension input |
   | L4    | A new page can use built-in UI                  |
   | L5    | A page or region needs custom UI                |
   | L6    | A new frontend plugin is needed                 |

   See [detailed reuse guidance](bui-ui-decision-tree/details.md#reuse-levels) for examples and carrying costs.

   - [ ] Compare L0–L3 in order. Record UX fit and release support as Yes, No, or Not sure; cite evidence for No and the next check for Not sure. The first level with two Yes answers is the lowest passing level.
   - [ ] Resolve lower-level Not sure answers, or explain why they remain open and keep the recommendation provisional. Record any higher L0–L3 proposal and why it was rejected.
   - [ ] For L4–L6, record the candidate level, why each lower level does not fit, and why you rejected any higher level someone proposed; link evidence.

3. **Gap and follow-up**

   - [ ] If a level passes and no capability is missing, record “None” for the gap type. Name the custom UI kind, if any, and use “None” for filing and follow-up fields when there is nothing to track.
   - [ ] If no level passes, check configuration or migration, release support, page inputs, and shared components. Fix configuration or migration issues and repeat step 2.
   - [ ] Classify any remaining gap. Record its type, custom UI kind, filing stream, owner, next action, tracking issue or target release, and closure check.

   Use the [gap guide](bui-ui-decision-tree/reference.md#find-a-missing-capability) and [gap definitions](bui-ui-decision-tree/details.md#gap-classification) to classify and route the issue.

4. **Decision**

   - [ ] If accepted, use [ADR-016](../adrs/common/016-plugin-factory-template-vs-plugin.md#decision) to choose a software template, existing plugin, or new plugin; use its [Propose/Review stage](../adrs/common/016-plugin-factory-template-vs-plugin.md#verification) for plugin proposals.
   - [ ] Record the proposed maintenance level (highest if work spans levels), lowest passing level from step 2, route and navigation, how the app registers and loads the UI, and what users see.
   - [ ] List the custom pages or regions, what the team will maintain, and why each custom part is needed. The level measures maintenance effort; it does not rate UX or approve the proposal.

5. **Consequences**

   - [ ] Record the UI owner and what to retest on each supported RHDH release.
   - [ ] Record removal impacts (routes, links, templates, and user tasks) and the accepted cost or limitation.

The five checklist headings match the ADR sections. Record the answers in the [ADR template below](#adr-format), following the [repository’s ADR guidance](../adrs/host/006-sdlc-document-structure.md). Complete the standard ADR header and Related section as usual.

## ADR format

Use this template to record the checklist results, reasons, and evidence in an ADR.
Keep working drafts in the team’s private SDLC repository. After approval,
publish the canonical ADR under `docs/adrs/{common,third-party,host}/` in this repository and update the
[ADR index](../adrs/index.md). [ADR-006](../adrs/host/006-sdlc-document-structure.md)
explains the two locations.

```markdown
# ADR-NNN: [Decision title]

**Audience:** `[common | host | third-party]` — see [ADR index](../index.md).
**Status:** Proposed
**Date:** YYYY-MM-DD
**Deciders:** [Decision-makers]
**Scope:** [Feature, user workflow, or component]

## Context

- **User goal and starting point:** [Goal and the page, link, or button where the task begins]
- **Workflow continuity:** [One surface or a flow across several pages; list the pages and handoffs in order]
- **Target RHDH release:** [Release]
- **Business fit:** [Product objective and why this work is in scope]
- **UX review:** [Reviewer and confirmation that users can complete the listed steps and forms in order]
- **Portal screen for each journey step:** [Screen for each step, or “none”]
- **New or changed pages:** [Steps or pages that need a change]
- **Navigation:** [Labels and entry point, such as a sidebar, tab, or link]
- **Experience cost:** [UX estimate of the cost of adding and removing this navigation]
- **Result screen for a backend-only change:** [Screen users rely on to see its results]
- **Plugin Factory intake, if all steps map to “none”:** [Product manager’s decision and referral, if any; Portal team’s Propose/Review decision; link the record. This does not approve a plugin.]

## Alternatives Considered

Check levels from L0 up until UX and engineering both answer Yes. For each level you leave behind, explain why it fails, name what you checked, and link evidence. For each Not sure, name the next check. Mark later levels Not checked unless someone proposed them. If you cannot check a lower level, explain why and keep the recommendation provisional.

| Level | Option                             | UX: meets the goal?                 | Engineering: supported in target release? | Reason, evidence, or next check |
| ----- | ---------------------------------- | ----------------------------------- | ----------------------------------------- | ------------------------------- |
| L0    | Change configuration               | [Yes / No / Not sure / Not checked] | [Yes / No / Not sure / Not checked]       | [Reason, evidence, or check]    |
| L1    | Reuse a built-in page              | [Yes / No / Not sure / Not checked] | [Yes / No / Not sure / Not checked]       | [Reason, evidence, or check]    |
| L2    | Reuse a sub-page or replace a part | [Yes / No / Not sure / Not checked] | [Yes / No / Not sure / Not checked]       | [Reason, evidence, or check]    |
| L3    | Add UI to an existing page         | [Yes / No / Not sure / Not checked] | [Yes / No / Not sure / Not checked]       | [Reason, evidence, or check]    |

**Higher proposed levels (L0–L3):** [List any level above the first passing level that someone proposed. Explain why it was rejected, and link the evidence.]

**L4–L6 alternatives:** [In level order, list each level below the proposed level and any higher level someone proposed. For each, explain why it does not meet the need or why it was chosen, and link the evidence.]

## Gap and follow-up

If no capability is missing, record “None” for Gap type. If custom UI remains, still record whether it is domain-specific or fills a platform gap. Use “None” for the filing stream and follow-up fields when there is nothing to file or track.

- **Gap type:** [Wiring or migration / target release is too old / missing page input / missing shared component / none]
- **Custom UI kind:** [Platform gap / domain-specific behavior / none]
- **Filing stream:** [Backstage upstream / RHDH product stream / Automation Portal / none]
- **Owner:** [Team]
- **Next action:** [Enable or fix / request / wait / workaround / build product-specific UI]
- **Tracking issue or target release:** [Issue, or release that adds the capability]
- **Completion or removal check:** [Test or change that closes the gap or removes the workaround]

## Decision

- **Lowest passing reuse level:** [L0–L3, or none]
- **Proposed maintenance level:** [L0–L6; if the proposal spans levels, use the highest]
- **Plugin delivery, if applicable:** [Software template / existing plugin / new plugin; see ADR-016]
- **Proposed route and navigation:** [Existing page, tab, or new page and how users reach it]
- **Architecture, registration, and rendering:** [New frontend system or legacy mount point; blueprint or extension; stock or custom loader; what users see]
- **Custom surfaces:** [Every page, route, or region this team will own; write None if there are none]
- **UI the team will maintain:** [Components and behavior]
- **Custom UI justification:** [Why each custom component or surface is needed]

## Consequences

- **UI owner:** [Team]
- **Release checks:** [What to retest on each supported RHDH release]
- **Removal impact:** [Routes, links, templates, or user tasks affected]
- **Accepted cost or limitation:** [Trade-off]

## Related

- [Related ADRs, or None]
```

## More detail

- [UI glossary](bui-ui-decision-tree/glossary.md)
- [Portal UI implementation reference](bui-ui-decision-tree/reference.md)
- [Detailed decision model and examples](bui-ui-decision-tree/details.md)
- [ADR-006: SDLC document structure](../adrs/host/006-sdlc-document-structure.md)
