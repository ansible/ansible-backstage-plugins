---
title: 'ADR-041: Organization partition for compliance data'
status: Accepted
date: 2026-11-23
deciders: Compliance portal
---

# ADR-041: Organization partition for compliance data

## Status

Accepted — 2026-11-23

## Context

Content Experience Architecture §6.6 says plugin rows are keyed by organization, and a query without that key is a bug. Gap analysis §2.1 deferred that for compliance: the tables had no `organizationId`, and the four portal operations used `organizationScope: 'shared'`. Audit events recorded the organization. The database did not.

The separate plugin database (`backstage_plugin_compliance`) isolates compliance from Catalog and Auth. It does not isolate organization A from organization B. Spike AAP-101931 compared a schema-per-tenant design with a separate database. This ADR keeps one compliance database and partitions rows.

## Decision

1. Every compliance-owned table carries `organization_id`: scans, findings, artifacts, profiles, remediation profiles, remediation executions, baseline targets, posture snapshots, and rule metadata. Indexes include that column. Profile slug is unique per organization. Rule metadata's primary key is `(organization_id, rule_id)`.

2. The active organization comes from portal context (`resolvePortalContext`). The four write operations use `organizationScope: 'organization'`, so `PortalOperations.execute()` refuses the call when that id is missing or ambiguous. User-facing reads use the same id. A row that belongs to another organization is not returned (404 on a direct id lookup, empty on a list).

3. Ingest has no user session. Scan launch stores `organization_id` on `compliance_scans`. `POST /findings/ingest` and artifact registration validate the per-scan ingest token, then bind that scan's organization for every following read and write. A body `organizationId` that does not match the scan is rejected with 403. The request does not get to choose the organization.

4. Existing rows are stamped `default` by migration `20260703_026`. A single-organization deployment sets `ansible.compliance.legacyOrganizationId` to its real organization id. Startup rewrites `default` rows to that id once. Development mode, which has no portal organization, uses that same configured id, or `default` when it is unset.

5. Retention cleanup deletes old findings for every organization. It is an operator task, not a caller's query.

6. Entitlements stay out of this change (gap analysis §1.1).

## Consequences

- Two organizations on one backend no longer share scans, findings, profiles, or remediations.
- A user who belongs to more than one organization must have a single active organization on the portal context. The resolver today supplies `organizationId` when the user has exactly one membership. An ambiguous membership is rejected rather than queried across organizations.
- A deployment that already has data and whose organization id is not `default` must set `ansible.compliance.legacyOrganizationId` before those rows are visible.
- The plugin database is unchanged. Organizations share it and stop sharing rows.
