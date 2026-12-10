# Automation Portal UI Customization Decision Rubric

Use the [assessment wizard](#ui-decision-rubric) to compare UI changes for an
Automation Portal workflow. Start with the smallest option that lets users
finish their task. Record what the Portal team will maintain and what to check
on each supported Red Hat Developer Hub (RHDH) release.

<div id="ui-decision-rubric"></div>

## Decision steps

1. **Map the task.** Write what the user needs to do and where they start. Name
   the page, tab, or form for each step. Use Catalog to find items, entity pages
   to view their details, and Software Templates to enter guided information
   and track tasks. Ask UX to review navigation and handoffs. Ask Plugin Factory
   to review a completely new workflow.
2. **Check reuse options in order.** Stop at the first option that meets the
   user's needs and works in the target release. For each option that does not
   work, record what you checked and why it failed. Check how the app connects
   the feature to a page. Then check what the feature displays. An extension
   blueprint can add a tab while that tab still uses custom UI.
3. **Find the missing capability.** Check that the feature is enabled, that the
   installed packages include it, that the page has an input for the new UI, and
   that Backstage UI components can provide the needed behavior. See the
   [gap reference](bui-ui-reference.md#diagnose-a-missing-capability) to find
   where to request a fix.
4. **Limit what the Portal team maintains.** Build new pages or regions from
   Backstage UI components and theme tokens. Keep custom behavior to the
   smallest useful area. For a temporary workaround, link to the issue or
   planned RHDH upgrade. Record how the team will know when it can remove the
   workaround.

| Level | Option                                                 | What to record before moving on                        |
| ----- | ------------------------------------------------------ | ------------------------------------------------------ |
| L0    | Configure an existing extension or change its metadata | Which settings you checked and what they support       |
| L1    | Reuse a built-in page and its navigation               | Which step the current page cannot support             |
| L2    | Reuse a sub-page or replace a nested component         | Which sub-page or supported component swap you checked |
| L3    | Add a tab, card, field, or action to an existing page  | Which page input you checked and what is missing       |
| L4    | Build a page or region from built-in components        | Which behavior the built-in components cannot provide  |
| L5    | Build custom UI for the page or region                 | What custom behavior is needed and where it will live  |
| L6    | Create a frontend plugin                               | The product decision, owner, and delivery plan         |

## ADR draft

The [assessment wizard above](#ui-decision-rubric) creates a draft; it does not
publish an ADR. Add the audience and decision-makers, assign the next global
ADR number, and review the recommendation. Keep process drafts in the
[`.sdlc/adrs/` folder](https://github.com/ansible/ansible-backstage-plugins/tree/main/.sdlc/adrs),
as described in the [SDLC README](https://github.com/ansible/ansible-backstage-plugins/blob/main/.sdlc/README.md).
When the ADR is approved, add the public copy under
`docs/adrs/{common,third-party,host}/` and update the [ADR index](../adrs/index.md).
See [ADR-006](../adrs/host/006-sdlc-document-structure.md) for the difference
between process drafts and published ADRs.

The draft follows this shape:

```markdown
# ADR-NNN: [Decision title]

**Audience:** [common | host | third-party]
**Status:** Proposed
**Date:** YYYY-MM-DD
**Deciders:** [Decision-makers]

## Context

[User goal, starting point, pages and forms, handoffs, and target RHDH release]

## Alternatives Considered

[Reuse levels checked, why they did not work, and evidence for options you cannot use]

## Decision

[Recommendation, proposed UI, how the app enables it, and what it displays]

## Consequences

[UI ownership, release checks, removal impact, accepted limitation, and gap follow-up]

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

Users need to enter a name in an execution environment template. The existing
Scaffolder form owns the field, navigation, and submission.

## Alternatives Considered

| Level | Finding                                                                                               |
| ----- | ----------------------------------------------------------------------------------------------------- |
| L0    | Schema rules can check the text, but cannot look up Catalog entries while the user types.             |
| L1–L2 | The existing page and sub-pages can host the form, but cannot provide the needed field behavior.      |
| L3    | A custom form field can add the field, but the built-in input cannot search Catalog or show feedback. |
| L4    | A built-in text input can show the field, but custom code is still needed for search and feedback.    |

## Decision

Use custom UI at L5 in a custom form field at L3. The field checks whether the
name already exists in Catalog and shows the result. The existing form keeps
its navigation and submission.

## Consequences

- On each supported RHDH release, check that the field loads, validates the
  name, and shows Catalog results.
- Templates that use `EEFileNamePicker` may be affected if the field is
  replaced. Check that they still submit the expected value.

## Related

[Add related ADRs, if applicable]
```

See the [field source and tests](https://github.com/ansible/ansible-backstage-plugins/tree/main/workspaces/content-development/plugins/portal-scaffolder-react/src/components/EEFileNamePicker).

## Further reading

- [UI glossary](bui-ui-glossary.md)
- [UI implementation reference](bui-ui-reference.md)
