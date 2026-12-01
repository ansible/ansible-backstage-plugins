---
title: 'ADR-041: Multi-Organization Launch Authorization (Portal + AAP)'
description: 'Who may launch compliance scans and remediations when Portal hosts multiple AAP organizations'
type: adr
status: accepted
date: 2026-11-30
product: 'AAP Compliance Dashboard'
---

# ADR-041: Multi-Organization Launch Authorization (Portal + AAP)

**Status:** Accepted (Portal-side org alignment **not implemented** — track implementation in [AAP-103178](https://redhat.atlassian.net/browse/AAP-103178))
**Date:** 2026-11-30
**Deciders:** Compliance engineering (product multi-org program)
**Extends:** [ADR-002](ADR-002-two-tier-rbac.md) — retains AAP token pass-through (Option C); adds explicit Portal org rules for scan/remediation **launch** (evolution of deferred Option B)

## Context

[ADR-002](ADR-002-two-tier-rbac.md) chose **Option A + C**: Backstage compliance permissions plus per-user AAP OAuth2 token pass-through (`x-aap-token`). AAP Controller RBAC is authoritative for whether a launch succeeds; Portal permissions are coarse (`compliance.scan.launch`, `compliance.remediate.launch`, `compliance.scan.read`).

Automation Portal starting v2.3.0 has **multi-organization** support: a logged-in user may belong to **one or more** AAP organizations. On Controller, a **job template (JT)** or **workflow job template (WJT)** belongs to **exactly one** organization, as does the **inventory** (and related credentials) used in a launch.

Today (ported POC / single-tenant data):

- Compliance data is **not** partitioned by `organizationId`.
- Operation descriptors use `organizationScope: 'shared'` so dispatch does not require a resolved active organization.
- **AAP** already enforces org membership and **execute** on the template plus access to the inventory; **Portal** does not yet assert that the caller’s organization context matches the template’s owning organization before calling Controller.

This ADR records the **launch authorization** product rules. **Schema partitioning, API query scoping, ingest org binding, and related code** are in scope for [AAP-103178](https://redhat.atlassian.net/browse/AAP-103178) — not duplicated here.

## Decision

Launch authorization for compliance **scan** and **remediation** is evaluated in **three layers**.
**All** must pass for a launch to proceed. Later sections refer to these layers by number and name:

| Layer | Name                        | Enforced by                     | Question                                                                                                                      |
| ----- | --------------------------- | ------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| **1** | Portal session and RBAC     | Portal (Backstage)              | Is there a signed-in user with the right compliance permission for this action?                                               |
| **2** | Portal organization context | Portal (Backstage)              | Is the user’s organization membership and active org aligned with the JT/WJT, inventory, and **launch org** for this request? |
| **3** | AAP Controller RBAC         | AAP Controller (caller’s token) | Can this user **execute** on the JT/WJT and use the inventory and credentials in the launch?                                  |

### Layer 1: Portal session and RBAC

- Caller has a **signed-in Backstage user** session (unchanged from ADR-002).
- Caller holds the appropriate Backstage permission:
  - **Scan launch**, profile/settings writes: `compliance.scan.launch`
  - **Remediation launch**: `compliance.remediate.launch`
- Read paths remain governed by `compliance.scan.read` and related policies.

Portal permissions mean “this user may perform this class of compliance action in this deployment,” not “this user may launch **any** template in **any** organization.”

### Layer 2: Portal organization context (target behavior)

For each launch, the backend resolves the **owning organization** of the resources involved in that launch:

| Resource                                                                        | Cardinality                                                      | Rule                                                                                                                                                                                                                           |
| ------------------------------------------------------------------------------- | ---------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Job template or workflow job template (JT/WJT) used for the scan or remediation | Exactly one org on Controller                                    | Template org is the **launch org** for that operation                                                                                                                                                                          |
| **Inventory** used for the launch                                               | Exactly one org on Controller; always explicit in compliance API | Compliance always passes `inventoryId` at launch. Layer 2 must resolve and validate inventory org against template org — see [Reference: template and inventory organization](#reference-template-and-inventory-organization). |

**Layer 2 checks** (after layer 1 passes; before layer 3 / Controller):

1. Resolve **launch org** from the JT/WJT used for the operation.
2. Confirm the caller is a **member** of launch org (Portal org membership resolution).
3. Ensure Portal **active organization** context is consistent with launch org when the user has multiple memberships (`organizationScope: 'organization'` once [AAP-103178](https://redhat.atlassian.net/browse/AAP-103178) lands).
4. Resolve org of the **inventory** (and any other launch-scoped Controller objects) and apply the
   pairing rules in [Reference: template and inventory organization](#reference-template-and-inventory-organization).
5. **Reject** the request (defense in depth) if any step fails, do not call Controller.

**Note:** **Layer 2 (Portal organization context)** is the main **implementation gap** on current
`main`. Until [AAP-103178](https://redhat.atlassian.net/browse/AAP-103178) lands, only layers **1**
and **3** apply in practice (session/RBAC + AAP pass-through).

### Layer 3: AAP Controller RBAC (authoritative for execute)

Every Controller API call uses the user’s **AAP OAuth2 token** (ADR-002 Option C). Controller remains **authoritative** for:

- **Execute** (launch) permission on the specific JT or WJT
- Access to the **inventory**, credentials, and other objects referenced in the launch
- Any org/team role constraints AAP applies to those objects

If Portal allows a launch but AAP denies it, the operation **fails** (typically HTTP 403 from Controller, surfaced by the compliance backend). Portal must not treat a global `compliance.*.launch` grant as overriding AAP.

### Launch flow (normative)

```text
Layer 1 — Portal session and RBAC
  Signed-in user + compliance.scan.launch | compliance.remediate.launch

Layer 2 — Portal organization context
  Launch org from JT/WJT; user ∈ launch org; active org consistent; inventory org paired (see Reference)

Layer 3 — AAP Controller RBAC
  Controller API with user token: execute on JT/WJT + inventory/credential access
  → Success | 403/404 from AAP
```

Remediation may issue **multiple** Controller launches (per rule or profile); **each** launch must satisfy the same three layers.

### Data partitioning and ingest (out of scope for this ADR)

Row-level `organizationId`, `ComplianceDatabase` filters, `organizationScope` changes, and ingest
cross-org rules are implemented under [AAP-103178](https://redhat.atlassian.net/browse/AAP-103178).
This ADR still **requires** that scan launch persist the resolved launch `organizationId` on the
scan row when that story lands, so machine ingest ([ADR-010](ADR-010-per-scan-ingest-token.md)) can
scope callbacks without inferring org at ingest time. **Layer 2 (Portal organization context)** and
that persisted key must use the same canonical org identifier.

## Reference: template and inventory organization

**Layer 2 (Portal organization context), check 4** uses the rules below. They do not add a fourth
authorization layer; they specify how Portal validates **pairing** of Controller objects within
layer 2.

On AAP, a JT/WJT may ship with a default inventory, prompt at launch, or leave inventory unset until
launch. Compliance always supplies `inventoryId` on scan launch (and remediation uses an inventory
for host scope). Portal must validate org on the **inventory instance actually launched**, not only
on the template.

### Cross-org template and inventory (default policy)

A user may belong to **multiple** organizations. That does **not** permit combining a JT/WJT from
**Org A** with an inventory from **Org B** in a single compliance launch.

| Choice                                   | Default outcome                                                                                                                                                                |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| JT/WJT in Org A + `inventoryId` in Org A | **Allowed** when layers 1–3 pass: layer 2 has user ∈ Org A and matching active org; layer 3 grants execute on template and inventory.                                          |
| JT/WJT in Org A + `inventoryId` in Org B | **Rejected by Portal** (HTTP 400 or 403) **before** Controller — even if the user is a member of both orgs and holds `compliance.scan.launch` / `compliance.remediate.launch`. |

**Rationale:**

- **Launch org** is the template’s organization. Persisted `organizationId` on the scan row
  ([AAP-103178](https://redhat.atlassian.net/browse/AAP-103178)) must match that launch org so data
  partition and ingest ([ADR-010](ADR-010-per-scan-ingest-token.md)) stay coherent.
- Membership in Org A and Org B means the user may launch **within** either org, not **across** orgs
  in one request. To scan Org B hosts, select an Org B template (or resolved Org B workflow) **and**
  an Org B inventory.
- AAP may still accept or deny some cross-org payloads depending on roles; compliance must **not**
  use that as the primary policy gate.

**Exception:** allowed cross-org template + inventory (e.g. shared inventory used from another
org’s template) requires an **explicit product decision and ADR revision**. Until then, implement
**same organization** for template and inventory on every launch validation path.

## Alternatives considered

| Alternative                                                                        | Outcome                                                                                                                                                                                                                            |
| ---------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **AAP only** — rely on Controller 403, no Portal org check                         | **Rejected** for multi-org Portal: poor UX, audit ambiguity, and APIs callable without aligning Portal org context to the template owner. Remains **interim** behavior until layer 2 (Portal organization context) is implemented. |
| **Portal-only** — infer org from Portal and call Controller with a service account | **Rejected**: breaks user-scoped AAP RBAC and violates ADR-002 pass-through.                                                                                                                                                       |
| **Fold into ADR-002**                                                              | **Rejected**: ADR-002 is accepted and describes tech-preview two-tier + pass-through; multi-org launch rules are a distinct evolution.                                                                                             |
| **One ADR for launch auth + DB partitioning**                                      | **Rejected**: partitioning is large, story-scoped work — tracked in [AAP-103178](https://redhat.atlassian.net/browse/AAP-103178); this ADR holds launch semantics only.                                                            |

## Consequences

### Positive

- Clear split: Portal = **who may try** + **which org context**; AAP = **what they may execute** on Controller.
- Aligns with AAP’s one-org-per-template model and inventory scoping.
- Defense in depth: Portal rejects obvious cross-org launches before round-trips to Controller.
- Ingest path can inherit `organizationId` from launch once [AAP-103178](https://redhat.atlassian.net/browse/AAP-103178) persists org on scans (ADR-010).

### Negative

- Portal must resolve template (and inventory) org from Controller or catalog configuration — extra API or config plumbing.
- Multi-org users need consistent **active organization** UX where `organizationScope: 'organization'` applies.
- Until layer 2 (Portal organization context) ships, behavior matches ADR-002 only: layer 1 + layer 3 only (global compliance permissions + AAP enforcement).

## Implementation notes (current codebase)

| Layer                                                                                                                  | Today (`ansible-backstage-plugins` compliance workspace)                                                                                                   |
| ---------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **1** — Portal session and RBAC                                                                                        | Implemented — `plugin.ts`, `routes/permissions.ts`, `compliance-common/src/permissions.ts`                                                                 |
| **2** — Portal organization context                                                                                    | **Not implemented** — [AAP-103178](https://redhat.atlassian.net/browse/AAP-103178); `organizationScope: 'shared'` defers active-org requirement until then |
| **3** — AAP Controller RBAC                                                                                            | Implemented — `getUserAapToken`, `ComplianceService.launchScan`, `ControllerClient` launch methods                                                         |
| `organizationId` on scan row at launch ([AAP-103178](https://redhat.atlassian.net/browse/AAP-103178), ties to layer 2) | **Not implemented**                                                                                                                                        |

**Relevant files:** `compliance-backend/src/service/ComplianceService.ts` (launch paths), `compliance-backend/src/service/ControllerClient.ts`, `compliance-common/src/operations.ts`, `portal-plugin-node` `PortalOperations` organization and entitlement checks.

## Related

- [AAP-103178](https://redhat.atlassian.net/browse/AAP-103178) — multi-org data isolation and implementation
- [ADR-002](ADR-002-two-tier-rbac.md) — two-tier Backstage + AAP pass-through (foundation)
- [ADR-003](ADR-003-single-assessment-jt.md) — assessment workflow/job template pattern
- [ADR-009](ADR-009-cac-remediation-via-direct-jt.md) — remediation job template launches
- [ADR-010](ADR-010-per-scan-ingest-token.md) — ingest must inherit org from scan at launch when multi-org persistence exists
