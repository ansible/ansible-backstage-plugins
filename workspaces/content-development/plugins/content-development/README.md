# Content Development frontend

`@ansible/plugin-content-development` owns interactive authoring workflows.
Content Management owns EE definition browsing and detail pages. The packages
do not import each other.

## Building a saved EE definition

The plugin contributes Build actions for the
`execution-environment-definition` content type through the Portal SDK. It
registers `content-development.ee-build` with `EntityWorkflowBlueprint` and
binds the workflow to an NFS page. The host resolves the route reference and
passes the complete entity reference, including namespace. Build is available
only for GitHub/GitLab-backed definitions and users granted
`ansible.execution-environments.build`.

The workflow authenticates with the entity's SCM provider, collects registry
and image settings, then calls the existing authorized catalog endpoint
`POST /api/catalog/ansible/ee/build`. Backend ownership stays in
`@ansible/plugin-scaffolder-backend-module-content-development`. This saved
definition flow is separate from creating an EE definition through a native
Scaffolder template. Existing Scaffolder action IDs are unchanged.

SCM tokens stay in memory and request headers. The OAuth resume record contains
only the entity reference and timestamp. The host supplies a router-local
`returnTo` destination, which the page validates before navigating. Direct
links fall back to the standard catalog entity route.

## Installing the frontend

### Prerequisites

- A host with the matching Portal SDK contribution provider and entity-workflow support.
- Host-provided React/React DOM 18.3-compatible APIs and `react-router-dom`
  `>=6.30.6 <7`. The peer minimum excludes older affected Router releases.
  Declaring a peer requirement does not update the router bundled by a host.
- The catalog API, SCM authentication APIs and permission API configured in the host.
- The Content Development EE build backend installed and configured.

### Procedure

1. Add `@ansible/plugin-content-development` to the host and install its default
   NFS feature from `@ansible/plugin-content-development/alpha`.
2. Enable Content Management for definition browsing. No feature-to-feature
   route binding or package dependency is required.
3. Grant the existing EE build permission to the intended users.

### Verification

Open a Git-backed saved definition. The Actions menu includes Build for an
authorized user. Without the contributor or its page, browsing remains
available and the host hides the Build action.

## Exporting for a dynamic host

From the repository root, run:

```console
yarn workspace @ansible/plugin-content-development export-dynamic --clean
```

Install the resulting frontend artifact through the host's native dynamic
plugin configuration. Export the host and contributors from matching source
revisions so the host includes the entity-workflow contract. This feature
package is separate from the SDK npm publication allowlist.
