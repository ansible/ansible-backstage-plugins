# Scaffolder backend modules

The former monolithic scaffolder backend module is replaced by two backend modules:

- `@ansible/plugin-scaffolder-backend-module-aap` provides the five `rhaap:*` actions, AAP template filters, and the `aap-api` Controller autocomplete provider. Its source is in `workspaces/aap/plugins/scaffolder-backend-module-aap/`.
- `@ansible/plugin-scaffolder-backend-module-content-development` provides the three `ansible:*` creator and EE actions and the `portal-catalog` collection autocomplete provider. Its source is in `workspaces/content-development/plugins/scaffolder-backend-module-content-development/`.

## Breaking migration

This cutover removes `@ansible/plugin-scaffolder-backend-module-backstage-rhaap` and does not retain a compatibility shim. Update backend wiring to load the AAP and content-development modules above.

The EE registration route `POST /ansible/ee` and cleanup route `DELETE /ansible/ee/:name` remain removed, with no HTTP replacements. EE definition creation uses the `ansible:create:ee-definition` Scaffolder action. Its permission-aware lifecycle adapter discovers the EE provider through the generic `portal-plugin-node` catalog provider registry; the provider implementation remains in the content-management catalog module.

Load `@ansible/backstage-plugin-catalog-backend-module-content` to retain PAH/Git catalog registration and contribute the EE provider. Configure the trusted provider ID as `ansible.ee.catalogProviderId`; the default deployment uses `content-management.execution-environments`.

## EE build endpoint ownership

Since #1169, `@ansible/plugin-scaffolder-backend-module-content-development`
owns EE build orchestration and registers the backend module
`content-development-ee-build`. The URL remains
`POST /api/catalog/ansible/ee/build` under the catalog HTTP namespace; the
Content Management catalog module provides the EE catalog provider and does not
dispatch GitHub Actions or GitLab pipelines. See the
[Content Development module README](https://github.com/ansible/ansible-backstage-plugins/blob/main/workspaces/content-development/plugins/scaffolder-backend-module-content-development/README.md)
for installation details.

The portal backend loads the full Content Development default loader, which
includes the build module. A catalog-only static host can install only the
build module with:

```ts
backend.add(
  import(
    '@ansible/plugin-scaffolder-backend-module-content-development/ee-build'
  ),
);
```

Choose one registration path. The current RHDH dynamic installer exports the
full Content Development loader; it does not provide a build-only dynamic
installer. Catalog-only RHDH deployments must install that full dynamic plugin
or use a host composition that adds the `/ee-build` entry directly. Never load
both the full loader and the dedicated entry.

## EE build authorization (F-03)

`POST /api/catalog/ansible/ee/build` requires `ansible.execution-environments.build`
(action `update`) in addition to EE view permission, catalog read permission,
access to the requested entity, and valid SCM credentials. A view-only user cannot
dispatch a build. The catalog and details pages expose Build only when the build
permission is allowed; the backend enforces it independently.

With permission enforcement enabled, grant the new permission only to roles that
should start builds. For example, an operator-managed RBAC policy can grant an
existing EE builder role:

```csv
p, role:default/ee-builder, ansible.execution-environments.build, update, allow
```

This grant does not replace the existing view/read grants. No build grant is
automatically added to viewer roles. Configure the deployment's permission policy
to deny this permission for users without an explicit grant; an allow-all policy
or disabled permission enforcement cannot distinguish builders from viewers.

Service callers are denied unless their authenticated Backstage subject appears
in the separate build allowlist:

```yaml
catalog:
  eeBuild:
    allowedServiceSubjects: []
```

Operators may add an approved service subject to this list after agreeing its
build use case. Missing or empty configuration denies every service caller.
Matching is exact, with no wildcard expansion. Registration in
`backend.auth.externalAccess` alone does not grant build access, and this list
does not create service credentials. Approved services still pass the permission,
entity-access, and SCM-credential checks. The explicit service guard applies even
if the permission policy allows service principals by default.

Authorization failures prevent GitHub workflow or GitLab pipeline dispatch.
Unauthenticated requests return 401 and denied permissions or service subjects
return 403. Permission-service failures also prevent dispatch.

This policy covers the retained build endpoint and its UI caller. Direct workflow
dispatch in generated scaffolder templates requires a separate authorization
assessment; lifecycle registration and deletion permissions are unchanged.
