> **Temporary draft PR location.** Canonical home is `ansible/testing/docs` → `docs/test_plans/portal/features/anstrat_2537_portal_bui_adoption.md`. This PR is only for review / meeting visibility until GitLab Developer access lands.

# ANSTRAT-2537: Automation Portal BUI Adoption

## Owners

- @tgeetika Tanwi Geetika (proposed plan owner)
- @rockygeekz Rakesh S (implementation and test contributor)
- Architecture review: @nilashishc Nilashish Chakraborty
- UX acceptance: @relimele Ran Eilmelech
- Product scope and trade-offs: @cbrandt Craig Brandt
- Lead Engineer, quality lead, Foundation Pod, and host-CI owner: confirm at refinement

## Summary

ANSTRAT-2537 migrates audited Automation Portal UI journeys onto the cheapest adequate supported Backstage surface, loads them as RHDH dynamic plugins, matches agreed UX, preserves existing authorization and data boundaries, and reduces Portal-owned maintenance through governance, author reuse, and host acceptance.

This plan covers Planned validation for those journeys. Cases stay Planned until executed with evidence. Unresolved sync modal/toast UX, template execution screens, and custom pickers that lack Ran/Craig confirmation stay Blocked or deferred and must not be silent-Passed. Dev-app and unit evidence support progress but do not replace named RHDH host acceptance.

## Related information

- [ANSTRAT-2537](https://redhat.atlassian.net/browse/ANSTRAT-2537) — Feature: Automation Portal BUI / UI adoption
- SDP: [handbook PR 1915](https://github.com/ansible/handbook/pull/1915) — `ANSTRAT-2537-Portal-BUI-Adoption.md`
- Decision standard: [ansible-backstage-plugins#1077](https://github.com/ansible/ansible-backstage-plugins/pull/1077)
- Audit / backlog: [AAP-95624](https://redhat.atlassian.net/browse/AAP-95624)
- Foundational: [AAP-100618](https://redhat.atlassian.net/browse/AAP-100618)
- Sync UX unresolved: [AAP-101660](https://redhat.atlassian.net/browse/AAP-101660), [AAP-83122](https://redhat.atlassian.net/browse/AAP-83122)
- Sibling portal plans: [portal_plugin_factory.md](portal_plugin_factory.md) (ANSTRAT-2497), [anstrat_2456_rhdh_2_1_compatibility.md](anstrat_2456_rhdh_2_1_compatibility.md), [portal_operator.md](portal_operator.md) (ANSTRAT-1816)
- Structure ref (AAP features): [28_vso_integration_test_plan.md](../../aap/features/28_vso_integration_test_plan.md)
- Official template: [default_test_plan.md.j2](https://gitlab.cee.redhat.com/ansible/testing/test-plan-ai/-/raw/main/src/test_plan_ai/templates/default_test_plan.md.j2)

## Requirements

Local traceability IDs mapped from SDP AC-1…AC-11 ([handbook PR 1915](https://github.com/ansible/handbook/pull/1915)). Jira End-to-End Test text stays in Jira.

| ID  | Requirement                                                                                                                                      | Source                                      |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------- |
| R1  | Decision tree / architecture approved and referenced                                                                                             | SDP AC-1                                    |
| R2  | Custom UI governance plus CI gates / exception index                                                                                             | SDP AC-2                                    |
| R3  | Delivery limited to audit-registry journeys                                                                                                      | SDP AC-3                                    |
| R4  | UX sign-off on RHDH 2.1+ BUI host                                                                                                                | SDP AC-4                                    |
| R5  | In-scope journeys on RHDH 2.1+; shell per decision tree; legacy removed or deferred                                                              | SDP AC-5                                    |
| R6  | Blueprint composition plus measurable debt reduction                                                                                             | SDP AC-6                                    |
| R7  | Prefer upstream primitives; classify platform vs domain gaps                                                                                     | SDP AC-7                                    |
| R8  | Unit + integration in CI; integration on named RHDH with dynamic plugins (SDP R9), not only the dev app                                           | SDP AC-8 / R9                               |
| R9  | Author guidance, shared packages, reusable agent skills                                                                                          | SDP AC-9 / AC-10                            |
| R10 | Record stock replacements; AAP parent-link to Feature                                                                                            | SDP AC-11                                   |

SDP and Slack deltas applied to these requirements:

- Import-drift CI ([PR 1040](https://github.com/ansible/ansible-backstage-plugins/pull/1040)): check must exist before 2537 closes; result remains advisory for now (Nilashish, Dec 2026).
- Visual regression suite is not a 2537 exit gate until Nilashish decides. TC0028 host UX acceptance remains required.
- Stock host pages that still paint MUI (for example parts of Templates) can meet AC-5 (SDP Q1); portal-owned L4+ follow BUI rules.
- Headers use stock/hybrid with documented Templates / Catalog / Details differences, not one BUI PluginHeader everywhere.

## Objective

Validate that audited Automation Portal UI journeys adopt the cheapest adequate supported Backstage surface, load as RHDH dynamic plugins, match agreed UX, preserve existing authorization and data boundaries, and reduce Portal-owned maintenance, including governance, author reuse, and host acceptance, without inventing unapproved sync or execution UX.

## Risks

| Risk                                                         | Impact | Mitigation                                                                                          |
| ------------------------------------------------------------ | ------ | --------------------------------------------------------------------------------------------------- |
| UX / Ran screenshots move during refinement                  | High   | Pin decision and screenshot versions; rerun affected cases; do not relabel old evidence             |
| Mac / laptop RHDH harness flaky (`automation-portal-local`)  | High   | Treat as early env only; TC0003, TC0004, and TC0028 require named host / CI                         |
| Sync modal/toast and unify Sync UX still New                 | High   | Keep related cases Blocked; test only current granular Sync until Ran/Craig approve                 |
| Template execution and custom pickers not in Ran Screenshots | High   | Block or defer TC0018 execution/picker rows until Ran/Craig confirm in/out                          |
| Import-drift advisory vs blocking confusion                  | Medium | Separate “check present” from “findings fail merge”                                                 |
| Guest / missing credentials mistaken for product Fail        | Medium | Require AAP-authenticated identities; Guest is not Pass for TC0005 / TC0006                         |
| Claiming L1 stock where Details is L4 composed               | Medium | TC0002 / TC0012 use AAP-101659 findings (L4; extensions for Violations/Deps)                        |
| Two-person capacity vs full audit                            | High   | Size by journey; keep Planned vs Executed separate                                                  |

## Testing Approach

Combine:

- Unit / interaction on `ansible-backstage-plugins` (filters, cards, headers, permissions helpers)
- Contract / integration against catalog/scaffolder/auth (mocks labelled)
- Host integration in CI: export dynamic plugins, load on named RHDH, run journey checks (SDP R9)
- E2E authenticated critical paths plus failure/recovery
- UX / manual on host: screenshot compare, keyboard/SR, light/dark, narrow
- Governance positive/negative for decision records, index, and import-drift presence

### Automated vs. Manual

| Track                    | Cases                                                                 | Notes                                                              |
| ------------------------ | --------------------------------------------------------------------- | ------------------------------------------------------------------ |
| Automated                | TC0010 query tests, card/header unit tests, CI host job (TC0004), governance fixtures (TC0022, TC0024) | Prefer CI artifacts and recorded plugin/host versions              |
| Manual / host acceptance | TC0028 area UX, TC0019 themes, TC0020 a11y judgment, future sync UX after mockups                     | Dev-app screenshots alone do not satisfy host acceptance           |

## Test Environment

| Component        | Details                                                                                          |
| ---------------- | ------------------------------------------------------------------------------------------------ |
| Dev app          | Isolated `ansible-backstage-plugins` checkout (`yarn start`) for fast checks only                |
| Required host    | Named RHDH 2.1+ with Portal as dynamic plugins; versions recorded per run                        |
| Optional local   | `automation-portal-local` / nfs-dev; does not replace CI host integration                        |
| Auth             | Agreed AAP / RHAAP provider; documented authorized / read-only / denied users                    |
| Browsers         | Confirm with QA at refinement                                                                    |
| Data             | Controlled Git / Collections / Templates / CI fixtures; real services for critical sync/register |

## Test Data Requirements

- Guest is not a substitute for AAP identity.
- Namespace fixtures; keep secrets outside git; no production write targets.
- Record user role, fixture set, plugin commit, and host image/version with each executed case.

## Security Testing

- Repository SAST, dependency, and secret scanning (pipeline links before approval).
- Agree host DAST with QA/security where applicable.
- Validate untrusted README/names/URLs, XSS sanitization, permission checks, token expiry, and secret-free logs.
- Do not weaken auth/TLS to make tests pass.

## Backward Compatibility and Feature Flags

- SDP: no migration feature flag; a migrated journey replaces legacy for that journey.
- Test migrated and deferred paths, compatible hosts, deep links, and existing permission contracts.
- Breaking route or UX changes need a recorded decision.

## ATF Library Requirements

- Identify host deploy/auth fixtures, catalog/scaffolder clients, and permission helpers with QA/PDE.
- Prefer reuse of existing ATF or portal harness pieces.
- Record gaps before declaring automation ready. Do not invent ATF APIs.

## Scope

### In Scope

- Audited journeys retained for aap / portal-core / content-development (`portal-scaffolder`), excluding EE delivery owned by [ANSTRAT-1758](https://redhat.atlassian.net/browse/ANSTRAT-1758)
- Shared navigation / chrome / auth rendering
- Git catalog, Git Details, fleet and per-repo CI, Collections, Templates, and approved Create/registration decisions
- Permissions, failure scenarios, navigation, RHDH dynamic-plugin validation, light/dark, accessibility, automation hooks
- Configuration, supported swaps/contributions, justified owned BUI composition, shared packages
- Governance, debt measurement, legacy cleanup, upgrade continuity

### Out Of Scope

- EE page migration ([ANSTRAT-1758](https://redhat.atlassian.net/browse/ANSTRAT-1758)); compliance experience
- Rebuilding NFS / Plugin Factory infrastructure ([ANSTRAT-2497](https://redhat.atlassian.net/browse/ANSTRAT-2497)); consume as dependency
- New authorization policy, catalog data model, or scaffolder backend behaviour (existing boundaries still tested)
- Ran prototype source as an acceptance measure (wireframes/screenshots only)
- Unapproved net-new journeys; inventing sync modal/toast before [AAP-101660](https://redhat.atlassian.net/browse/AAP-101660) / Ran approval

## Entry Criteria

- First-cut journey scope and UX expectations agreed; unresolved items marked Blocked
- SDP AC IDs stable (or mapping updated if Jira renumbers)
- Implementation builds/exports available for journeys under test
- Host/version/auth/data matrix recorded for execution runs
- Architecture approval for migrated journeys tracked independently from proof

## Exit Criteria

- Required unit, integration, and critical E2E pass in CI on the named RHDH target
- Repository quality gates (for example Sonar new-code) at the approved threshold
- Every audited in-scope journey has migrate/defer plus host UX evidence (TC0028)
- Security / permission / error / a11y / upgrade criteria met or dispositioned
- Governance artefacts present (including import-drift check in CI); blocking severity per latest architecture decision
- Debt guardrails hold; required legacy removed; evidence linked in Jira/TestLink/dashboard

## Requirements Traceability

| Requirement | Cases                                                                 |
| ----------- | --------------------------------------------------------------------- |
| R1          | TC0001, TC0002, TC0027                                                |
| R2          | TC0022, TC0023, TC0024, TC0025                                        |
| R3          | TC0001, TC0018, TC0030                                                |
| R4          | TC0004, TC0019, TC0020, TC0021, TC0028                                |
| R5          | TC0003 through TC0021, TC0026, TC0028, TC0029                         |
| R6          | TC0002, TC0022 through TC0026, TC0029                                 |
| R7          | TC0002, TC0023, TC0027                                                |
| R8          | TC0004, behavioural cases under Scenarios 02–04, TC0030               |
| R9          | TC0027                                                                |
| R10         | TC0001, TC0026, TC0028                                                |

## Tests

Every case below is Planned unless noted in the Manual Execution Record. Status values for execution: Planned / Pass / Fail / Blocked / N/A.

Unresolved items that must not silent-Pass:

| Topic                                         | Source                                      | Plan treatment                                                                 |
| --------------------------------------------- | ------------------------------------------- | ------------------------------------------------------------------------------ |
| Sync dialog / toast Desired UI                | [AAP-101660](https://redhat.atlassian.net/browse/AAP-101660) New | Test current Sync + confirm/polling only; modal/toast cases Blocked            |
| Unify Sync UX                                 | [AAP-83122](https://redhat.atlassian.net/browse/AAP-83122) New   | Out until scoped                                                               |
| Template execution wizard + running task UI   | Tanwi: not in Ran Screenshots               | TC0018 execution rows Blocked or deferred with owner                           |
| Custom scaffolder pickers                     | Tanwi + AAP-100620 keep notes               | Explicit Planned/Deferred; list page is not pickers                            |
| Violations/Dependencies as built-in Details tabs | AAP-101659                               | MVP = extension slots                                                          |
| Visual regression suite                       | Nilashish TBD                               | Not an exit criterion yet                                                      |

### Scenario 01 — Governance, host, and auth

#### Test Case TC0001: Scope and journey traceability

- **Objective:** Registry matches delivery.
- **Requirements:** R1, R3, R10
- **Procedure:**
  1. Reconcile the audit registry with disposition, stories, and tests.
  2. Confirm each in-scope journey has owner, level, status, and test links.
- **Expected result:** No unapproved net-new journey appears as in-scope delivery without a recorded decision.

#### Test Case TC0002: Cheapest adequate reuse and exceptions

- **Objective:** Honest Brad levels and exception records.
- **Requirements:** R1, R6, R7
- **Procedure:**
  1. Compare decision records to the running UI for migrated journeys.
  2. Reject “imports look BUI” as proof of cheapest adequate reuse.
  3. Confirm rejected cheaper options and exceptions are evidenced.
- **Expected result:** L4 Details is not labelled L1; exceptions are explicit; cheaper rejected options are recorded.

#### Test Case TC0003: Package export and host registration

- **Objective:** Dynamic plugins load on the host.
- **Requirements:** R5
- **Procedure:**
  1. Build and export the candidate plugins.
  2. Install on the named host and restart.
  3. Inspect contribution resolution and routes.
- **Expected result:** Contributions resolve; routes load; shared dependencies are present.

#### Test Case TC0004: CI host verification

- **Objective:** Named RHDH CI proves plugins.
- **Requirements:** R4, R8
- **Procedure:**
  1. Run the supported-host job on the implementation commit.
  2. Inspect artifacts for exported plugins and recorded versions.
- **Expected result:** Exported plugins load on the named image with versions recorded. Dev-app alone fails this case.

#### Test Case TC0005: Authentication and identity

- **Objective:** Correct identity handling for Portal journeys.
- **Requirements:** R5
- **Procedure:**
  1. Sign in and out with an AAP-backed identity.
  2. Exercise deep-link entry and expired/invalid session handling.
- **Expected result:** Correct identity; no unintended Guest Pass; no credential leak.

#### Test Case TC0006: Authorization and data boundaries

- **Objective:** UI and backend enforce permissions.
- **Requirements:** R5
- **Procedure:**
  1. Exercise authorized, read-only, and denied users.
  2. Confirm hidden actions remain denied at the API.
- **Expected result:** UI and backend enforce the same permission boundaries.

#### Test Case TC0007: Navigation and route continuity

- **Objective:** Migrated and deferred routes remain usable.
- **Requirements:** R5
- **Procedure:**
  1. Exercise sidebar, tabs, back/forward, and bookmarks for migrated and deferred journeys.
- **Expected result:** Agreed page and context; accepted redirects; no mic-404 for permitted users.

### Scenario 02 — Chrome and catalog journeys

#### Test Case TC0008: Shared headers and action placement

- **Objective:** Page-specific stock/hybrid headers behave as decided.
- **Requirements:** R4, R5
- **Procedure:**
  1. Inspect Templates, catalog, and Details under the stock/hybrid decision.
  2. Exercise long titles and narrow width.
- **Expected result:** Documented page-specific arrangements are accepted; Sync/Add grouping is correct; no overflow.

#### Test Case TC0009: Git catalog data and links

- **Objective:** Catalog columns and links are honest.
- **Requirements:** R5
- **Procedure:**
  1. Inspect catalog columns, Details links, and external links for sample repositories.
- **Expected result:** Honest columns; correct Details/external links; no invented sync status.

#### Test Case TC0010: Filters, stars, search, and pagination

- **Objective:** Catalog filter controls behave as agreed.
- **Requirements:** R5
- **Procedure:**
  1. Exercise All / Starred / Source / Tags filters, search, and pagination.
  2. Clear filters and confirm the restored view.
- **Expected result:** Filters behave; no silent Owner/Owned; clear restores the view.

#### Test Case TC0011: Row/header actions and menus

- **Objective:** Current Sync and row actions are safe and usable.
- **Requirements:** R5
- **Procedure:**
  1. Exercise row and header actions, including current Sync, via pointer and keyboard.
  2. Confirm error handling and no double submit.
- **Expected result:** Keyboard-safe actions; usable errors; Sync remains the current control until AAP-101660 lands.

#### Test Case TC0012: Git Details entity scope

- **Objective:** Details composition matches the L4 interim decision and AAP-101659 findings.
- **Requirements:** R5, R10
- **Procedure:**
  1. Open at least two repositories.
  2. Inspect Overview, CI, and Collections; exercise deep links and a missing README.
  3. Confirm Violations/Dependencies treatment and leftover MUI exceptions.
- **Expected result:**
  - Composed Details treated as L4 interim (L3 blocked on Catalog slots / #33438 family)
  - Built-ins Overview, CI Activity, Collections
  - Violations/Dependencies remain extensions, not required built-ins
  - Entity context is not stale; permissions apply to tabs/actions
  - Leftover MUI menus/icons are recorded as exceptions, not silent debt

#### Test Case TC0013: Fleet CI versus one-repository CI

- **Objective:** Fleet and entity CI evidence stay distinct.
- **Requirements:** R5
- **Procedure:**
  1. Compare fleet CI views with one-repository CI Activity for the same fixtures.
- **Expected result:** Fleet is not proof of entity CI, and entity CI is not proof of fleet.

#### Test Case TC0014: CI statuses, triggers, links, and failures

- **Objective:** CI presentation is honest and safe.
- **Requirements:** R5
- **Procedure:**
  1. Inspect success, failure, empty, and error CI states.
  2. Follow external links where present.
- **Expected result:** Text plus color convey status; external links are safe; empty/error states are honest.

#### Test Case TC0015: Collections catalog

- **Objective:** Collections list semantics match the agreed UX.
- **Requirements:** R5
- **Procedure:**
  1. Inspect version, source, and latest-only behaviour for Collections.
- **Expected result:** Agreed semantics; no removed prototype fields.

### Scenario 03 — Templates and Create

#### Test Case TC0016: Templates page and card configuration

- **Objective:** Templates list/cards match the hybrid decision.
- **Requirements:** R5, R8
- **Procedure:**
  1. Browse, filter, and star templates.
  2. Inspect card metadata presence/absence and the hybrid header.
- **Expected result:** Agreed experience; no Tech Docs/Author/Owners per decision; stock MUI host paint is acceptable per SDP Q1 where the journey stays on stock.

#### Test Case TC0017: Filtered Templates handoff

- **Objective:** Filtered entry into Templates is clear and reversible.
- **Requirements:** R5
- **Procedure:**
  1. Enter Templates from a filtered handoff URL or banner.
  2. Clear the filter and confirm restoration.
- **Expected result:** Subset plus banner/URL are clear; clear restores the list; no wrong workflow.

#### Test Case TC0018: Registration/Create and scaffolder execution

- **Objective:** Only approved Create/register paths are covered; execution stays gated on scope.
- **Requirements:** R3, R5
- **Procedure:**
  1. Exercise the approved Add/register path.
  2. If Ran/Craig confirm execution in scope, continue select → validate → submit → task.
  3. Otherwise mark execution, running-task UI, and custom pickers Blocked or deferred.
- **Expected result:** Only the approved journey Passes. Selection screen alone is not execution Pass. Execution wizard, running-task screen, and custom pickers remain Blocked/deferred until Ran+Craig confirm.

### Scenario 04 — Quality cross-cuts and governance

#### Test Case TC0019: Theme and styling exceptions

- **Objective:** Light/dark and second-kit behaviour meet host UX expectations.
- **Requirements:** R4, R5
- **Procedure:**
  1. Inspect migrated journeys in light and dark themes.
  2. Audit second-kit usage; confirm stock MUI contributions follow SDP Q1 interop.
- **Expected result:** Themes render correctly; exceptions are documented.

#### Test Case TC0020: Accessibility and responsiveness

- **Objective:** Keyboard, names, SR, zoom, and narrow layouts are acceptable.
- **Requirements:** R4
- **Procedure:**
  1. Exercise keyboard paths, accessible names, screen-reader cues, zoom, and narrow width on critical journeys.
- **Expected result:** Agreed a11y and responsiveness bar met or dispositioned with owner.

#### Test Case TC0021: Loading, empty, partial, and error states

- **Objective:** States stay honest; no invented toast UX.
- **Requirements:** R5
- **Procedure:**
  1. Force loading, empty, partial, and error conditions for catalog/sync/templates paths.
- **Expected result:** Distinct honest states; no false sync-success; no invented toast UX before AAP-101660.

#### Test Case TC0022: Decision and index CI gates

- **Objective:** Missing or invalid governance records fail as required.
- **Requirements:** R2
- **Procedure:**
  1. Run positive and negative fixtures for decision records and the exception index.
- **Expected result:** Missing/invalid records fail according to the gate rules.

#### Test Case TC0023: Platform-gap versus domain-custom records

- **Objective:** Platform vs domain classification stays accurate.
- **Requirements:** R7
- **Procedure:**
  1. Review platform-gap and domain-custom records for upstream links and exit conditions.
- **Expected result:** Classifications and exit conditions are explicit and current.

#### Test Case TC0024: Import drift and baseline updates

- **Objective:** Import-drift CI check exists; advisory findings are understood.
- **Requirements:** R2
- **Procedure:**
  1. Confirm the import-drift check is present in CI.
  2. Confirm current severity is advisory until architecture makes it blocking.
- **Expected result:** Check present (required for close). Advisory findings are acceptable until blocking is wired.

#### Test Case TC0025: Reproducible debt measurement

- **Objective:** Debt measurement rules are stable between baseline and final.
- **Requirements:** R6
- **Procedure:**
  1. Apply the same measurement rules at baseline and at the final checkpoint.
- **Expected result:** Comparable measurements; rule changes are recorded.

#### Test Case TC0026: Legacy removal and deferred journeys

- **Objective:** Journey-only legacy is gone; deferrals have owners.
- **Requirements:** R5, R10
- **Procedure:**
  1. Confirm removed legacy for migrated journeys.
  2. Confirm deferred journeys have owners and follow-up links.
- **Expected result:** No orphan legacy for migrated journeys; deferrals owned.

#### Test Case TC0027: Published reuse, guidance, and agent workflow

- **Objective:** Authors reuse published guidance instead of copying pages.
- **Requirements:** R1, R9
- **Procedure:**
  1. Have a second consumer follow published guidance and the decision tree.
- **Expected result:** No copied pages; guidance points at the decision tree and shared packages.

#### Test Case TC0028: Area-by-area UX acceptance

- **Objective:** Named RHDH host UX acceptance for audited areas.
- **Requirements:** R4, R10
- **Procedure:**
  1. On the named RHDH host, compare each audited area to Ran acceptance or owned diffs.
- **Expected result:** Host evidence recorded. Local screenshots alone do not satisfy this case.

#### Test Case TC0029: Upgrade and state continuity

- **Objective:** Agreed previous → target continuity holds.
- **Requirements:** R5, R6
- **Procedure:**
  1. Exercise the agreed upgrade or continuity path for in-scope journeys and retained state.
- **Expected result:** Continuity matches the agreed path; breaks are dispositioned.

#### Test Case TC0030: Performance and complete audit coverage

- **Objective:** Perf budgets and full registry coverage.
- **Requirements:** R8, R3
- **Procedure:**
  1. Record agreed performance budgets where defined.
  2. Confirm every audit-registry row has Pass or an owned disposition.
- **Expected result:** Budgets met or dispositioned; registry coverage complete.

## Open Decisions and Dependencies

1. Stock/hybrid header accepted differences (Templates / Catalog / Details) — engineering docs and Slack; confirm in plan review.
2. Final per-view fields, actions, and filters.
3. Card metadata and Create vs Add repository semantics.
4. Full audited journey register beyond initial stories.
5. Named host/upgrade/topology/browser matrix and performance budgets.
6. Baseline inventory paths, CI owners, ATF gaps.
7. Review owners and Persona/workflow completion.
8. Ran/Craig: sync dialogs/toasts; template execution; custom pickers in/out.
9. Nilashish: visual regression ownership; import-drift blocking timing.
10. Test-plan refinement Jira / TestLink IDs for 2537 (fill when known).

## Manual Execution Record

Engineering evidence only. These rows are not Feature Pass for ANSTRAT-2537.

| When           | What                                      | Evidence                                                                 | Near cases              | Label                    |
| -------------- | ----------------------------------------- | ------------------------------------------------------------------------ | ----------------------- | ------------------------ |
| 2026-12-01     | Templates hybrid header / filters / cards | Branch `aap-2537-self-service-templates-from-scratch` commits `004f107f`, `d1610b7d` | TC0008, TC0010, TC0016 | Executed (dev)           |
| 2026-12-01     | Unit/interaction suites                   | 104 tests green (Home, cards, tabs, CatalogSync*, PageHeader)            | TC0016 unit / R8 partial | Executed (unit)          |
| 2026-11-23     | Git Details BUI L4 MVP                    | AAP-101659 findings; commit `0cf22f73`                                   | TC0012                  | Executed (dev); RHDH skipped |
| 2026-12-01–02  | Local visual attempt                      | Guest/401 / mic-404 without AAP session                                  | TC0005, TC0006          | Blocked (local auth)     |
| —              | Named RHDH CI / Ran host UX               | —                                                                        | TC0003, TC0004, TC0028  | Not executed             |
| —              | Sync modal/toast Desired UI               | AAP-101660 New                                                           | TC0011, TC0021          | Not executed             |
| —              | Template execution + pickers              | Awaiting Ran/Craig                                                       | TC0018                  | Not executed             |

Result record columns for later execution runs:

`Test ID | Journey/story | Status | Plugin commit | Host image/version | User role and data | Expected/actual | CI/log/screenshot | Defect/exception | Reviewer/date`
