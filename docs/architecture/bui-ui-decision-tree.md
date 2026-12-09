# UI decision tree for Portal plugins

Use this guide when changing an Automation Portal workflow. Choose the smallest
change that lets users finish the job, then record what the Portal will own and
retest on each supported Red Hat Developer Hub (RHDH) release.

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

## Decision record template

Save one record per change under `docs/ui-decisions/`. Use the highest level
the change introduces and name the custom region if it sits inside a
lower-level contribution.

```markdown
- Goal and navigation: [User goal, entry point, owning surface, and handoffs]
- Decision: [Product fit, reuse level, registration, and what renders]
- Alternatives: [Cheapest first, with evidence for each lower level and any higher option proposed]
- Ownership and cost: [Custom UI, what to retest per release, and what removal would affect]
- Gap and exit (if applicable): [Gap, owning team, issue or upgrade, and removal check]
```

## Worked example for naming an execution environment in a template form

- **Goal and navigation.** Enter a name while filling in an execution
  environment template. The existing Scaffolder form owns the step.
- **Decision.** Overall level: L5, because the field has bespoke UI. It attaches
  at L3 through the stock form's form-field extension point. It gives file-name
  feedback and checks for an existing Catalog entity. The form still owns
  navigation and submission.
- **Alternatives.** At L0, the schema can express string constraints. The
  Catalog lookup requires runtime behavior. At L1 and L2, the stock page and
  sub-pages host the wizard but lack this field behavior. At L3, the form-field
  input keeps the change inside the wizard. At L4, a stock text input can render
  the control. The lookup and feedback still need domain-specific logic.
- **Ownership and cost.** Retest field registration, validation, and Catalog
  feedback on supported host releases. Replacing the field would affect
  templates that reference `EEFileNamePicker` and would require checking that
  they still submit the expected value.
- **Gap and exit.** The existing form-field extension point supports this
  domain-specific behavior.

See the [field source and tests](https://github.com/ansible/ansible-backstage-plugins/tree/main/workspaces/content-development/plugins/portal-scaffolder-react/src/components/EEFileNamePicker).

## Further reading

- [UI glossary](bui-ui-glossary.md)
- [UI implementation reference](bui-ui-reference.md)
