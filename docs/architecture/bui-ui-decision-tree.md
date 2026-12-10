# UI Customization Decision Rubric

> **Status:** Draft for review · **Program:** Automation Portal UI adoption · **Audience:** Plugin developers, UX, and engineering leads · **Scope:** Choosing when to configure, reuse, compose, or build UI for the Automation Portal on RHDH 2.1 and later with Backstage’s new frontend system.

Use this checklist to choose the smallest UI change that meets the user’s goal. Supporting references explain the [decision model and examples](bui-ui-decision-tree/details.md), define terms in the [glossary](bui-ui-decision-tree/glossary.md), and show what to check in a running RHDH app in the [implementation reference](bui-ui-decision-tree/reference.md).

## Decision tree

1. **Context**

   - [ ] State the user’s goal in one sentence.
   - [ ] Name the starting page, link, or button.
   - [ ] List the actions and forms the user needs, in order.
   - [ ] Name the target RHDH release.
   - [ ] Name the product goal and why this work is in scope.
   - [ ] Ask the UX reviewer to check that users can complete the task by following the listed steps and forms in order.
   - [ ] For each step, name the Portal screen where the user completes the task. Write “none” if no screen supports it.
   - [ ] Mark steps that need a new or changed page.
   - [ ] Choose the navigation labels and entry point. Ask UX to estimate the cost of adding and removing this navigation.
   - [ ] If the change is backend only, name and assess the screen users rely on to see its results.
   - [ ] If every step maps to “none,” ask the Portal product manager whether to take on the journey or refer it to [Plugin Factory intake](bui-ui-decision-tree/glossary.md#plugin-factory-intake). Record the product manager’s decision, any referral, and the Portal team’s [Propose/Review outcome](../adrs/common/016-plugin-factory-template-vs-plugin.md#verification). See [Gate 0](bui-ui-decision-tree/details.md#decision-gates).

   See [journey decomposition](bui-ui-decision-tree/details.md#journey-decomposition).

2. **Alternatives Considered**

   **Reuse levels**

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

   - [ ] Assess L0–L3 in order. At each level, ask UX whether it meets the goal and engineering whether the target release supports its required settings, page input, or component.
   - [ ] Record UX and engineering answers as Yes, No, or Not sure. For each No, link evidence; for each Not sure, list what to verify.
   - [ ] Resolve any lower-level Not sure before moving on. If you cannot, explain why and keep the recommendation provisional.
   - [ ] The first level where UX and engineering both answer Yes is the lowest passing level.
   - [ ] Record any higher L0–L3 level someone proposed and why it was rejected.
   - [ ] Compare relevant L4–L6 options and identify a candidate level. Record why each lower level does not fit and why you rejected any higher level someone proposed. Confirm the proposed level in step 4.

3. **Gap and follow-up**

   - [ ] If an L0–L3 level passes and no capability is missing, record “none” for the gap type and filing stream. Name the custom UI kind, if any, and use “none” for owner and follow-up fields when nothing needs tracking.
   - [ ] If no level passes, check app configuration and migration status. If the feature is disabled or migration is incomplete, fix it and repeat step 2.
   - [ ] Check installed package versions. If the target release lacks the capability, name a release that adds it or state that the team will wait.
   - [ ] Check the owning page’s declared extension inputs. If an input is missing, name the page owner and file a request.
   - [ ] Search Backstage UI for a component with the needed behavior. If none exists, use the gap definitions to choose whether to request a platform component or build product-specific UI.
   - [ ] Classify the gap as wiring or migration, version, missing page input, or missing shared component. Say whether custom UI is domain-specific or fills a platform gap, and name the filing stream.
   - [ ] Name the gap owner, next action, issue or target release, and check that closes the gap or removes the workaround.

   Use the [gap guide](bui-ui-decision-tree/reference.md#find-a-missing-capability) to find where to request a fix. The [gap definitions](bui-ui-decision-tree/details.md#gap-classification) explain how to classify each blocker.

4. **Decision**

   - [ ] If the journey was accepted, use [ADR-016](../adrs/common/016-plugin-factory-template-vs-plugin.md#decision) to choose a software template, an existing plugin, or a new plugin.
   - [ ] Set the proposed maintenance level. If it spans levels, use the highest level required from the table above.
   - [ ] Record the lowest passing reuse level from step 2, or “none” if no L0–L3 level passed.
   - [ ] Name the proposed route and navigation.
   - [ ] Record how the app registers and loads the UI, what renders it, and what users see.
   - [ ] List the pages and regions the team will own, the UI it will maintain, and why each custom part is needed.
   - [ ] Treat the score as a maintenance level; it does not rate user experience or approve the proposal.

5. **Consequences**

   - [ ] Name the UI owner and what to retest on each supported RHDH release.
   - [ ] List the routes, links, templates, and user tasks affected if the UI is removed.
   - [ ] Record the accepted cost or limitation.

The five numbered checklist headings match the ADR sections. After completing the checklist, record the answers in an ADR using the [template below](#adr-format) and the [repository’s ADR guidance](../adrs/host/006-sdlc-document-structure.md). Complete the standard ADR header and Related section as usual.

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
