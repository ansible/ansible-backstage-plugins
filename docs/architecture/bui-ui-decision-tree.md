# Automation Portal UI Customization Decision Rubric

Use this guide when changing an Automation Portal workflow. Choose the smallest
change that lets users finish the job, then record what the Portal will own and
retest on each supported Red Hat Developer Hub (RHDH) release.

<div id="ui-decision-rubric"></div>

## Decision steps

1. **Find where the task belongs.** Write the user's goal and entry point.
   Identify which existing page, tab, or form owns each step. Use Catalog to
   find items, entity pages for details, and Software Templates for guided input
   and task progress. UX reviews navigation and handoffs. Send a wholly new
   workflow to Plugin Factory intake for a product decision.
2. **Try the reuse levels in order.** Stop at the first option that supports the
   workflow. For each lower level, record what you checked and why it fell
   short. Assess registration and rendering separately. A blueprint can attach
   a contribution to a host page while the contribution still renders custom UI.
3. **Check what's missing.** In order, verify that the feature is registered and
   enabled, that the host's installed packages include it, that the owning
   extension accepts the contribution, and that existing Backstage UI
   components can provide the behavior. See the
   [gap reference](bui-ui-reference.md#diagnose-a-missing-capability) for where
   to file the fix.
4. **Limit what the Portal owns.** For a new surface, start with Backstage UI
   components and their theme tokens. Keep domain-specific behavior in the
   smallest useful region. For a temporary platform workaround, link the issue
   or host upgrade and record what to verify before removing it.

| Level | Option                                                   | Evidence when moving on                                         |
| ----- | -------------------------------------------------------- | --------------------------------------------------------------- |
| L0    | Configure an existing extension or change its metadata   | The keys or metadata checked and what they support              |
| L1    | Use a stock page and its existing navigation             | The step users cannot complete in the running host              |
| L2    | Reuse a stock sub-page or swap a nested component        | The sub-page, component, or supported swap point checked        |
| L3    | Add a tab, card, field, or action to an existing surface | The extension input checked and any missing capability          |
| L4    | Compose a new page or region from stock components       | The behavior stock composition cannot provide                   |
| L5    | Build bespoke UI for the page or region                  | The custom behavior and whether it fits inside an existing host |
| L6    | Create a frontend plugin                                 | The intake decision, owner, and delivery plan                   |

## ADR draft

The wizard produces an unnumbered ADR draft with the repository's ADR sections.
Complete the audience and deciders, assign the next global ADR number, and
review the recommendation before treating it as a decision. Keep process drafts
in the team's `.sdlc/adrs/` tree. When ready to publish, add the canonical ADR to
`docs/adrs/{common,third-party,host}/` and update the ADR index. See the
[ADR conventions](../adrs/index.md) and [document structure decision](../adrs/host/006-sdlc-document-structure.md).

The draft follows this shape:

```markdown
# ADR-NNN: [Decision title]

**Audience:** [common | host | third-party]
**Status:** Proposed
**Date:** YYYY-MM-DD
**Deciders:** [Decision-makers]

## Context

[User goal, journey, owning surface, handoffs, and target RHDH release]

## Alternatives Considered

[Reuse levels in order, checks, and evidence for blocked levels]

## Decision

[Recommendation, proposed implementation, registration, and rendering]

## Consequences

[UI ownership, retesting, removal impact, trade-off, and gap follow-up]

## Related

[Related ADRs, if applicable]
```

## Worked ADR example: naming an execution environment

```markdown
# ADR-XXX: Add a name field to the execution environment template

**Audience:** `host`
**Status:** Proposed
**Date:** YYYY-MM-DD
**Deciders:** [Decision-makers]

## Context

Users need to enter a name while filling in an execution environment
template. The existing Scaffolder form owns the step, navigation, and
submission.

## Alternatives Considered

| Level | Finding                                                                                                                            |
| ----- | ---------------------------------------------------------------------------------------------------------------------------------- |
| L0    | Schema constraints validate the string but cannot provide runtime Catalog lookup.                                                  |
| L1–L2 | The stock page and its sub-pages host the wizard but do not provide the required field behavior.                                   |
| L3    | The form-field extension point places the field in the existing form; the stock input does not provide Catalog lookup or feedback. |
| L4    | A stock text input can render the control, but the lookup and feedback still need domain-specific logic.                           |

## Decision

Use bespoke UI at L5, registered through the form-field extension point at L3.
The field provides filename feedback and checks for an existing Catalog
entity. The form retains navigation and submission.

## Consequences

- Retest field registration, validation, and Catalog feedback on supported host releases.
- Replacing the field affects templates that reference `EEFileNamePicker`; verify that they still submit the expected value.

## Related

[Add related ADRs, if applicable]
```

See the [field source and tests](https://github.com/ansible/ansible-backstage-plugins/tree/main/workspaces/content-development/plugins/portal-scaffolder-react/src/components/EEFileNamePicker).

## Further reading

- [UI glossary](bui-ui-glossary.md)
- [UI implementation reference](bui-ui-reference.md)
