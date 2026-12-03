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

### EE authoring fields

This plugin registers the EE authoring pickers on Backstage's native Scaffolder
and the Portal contributions provider. Install it in hosts that run EE
definition templates. Template `ui:field` names stay the same.

Hosts that use Backstage's standard `github.com` and `gitlab.com` OAuth clients
can set `ansible.ee.usePopupOAuth: true` when `enableExperimentalRedirectFlow`
is enabled. Native EE publishing then opens a popup and keeps the current
wizard step and form values in memory. Allow popups from the Portal origin.
Hosts with custom public SCM auth mappings should use their own SCM auth API
by leaving `ansible.ee.usePopupOAuth` unset.

On hosts using the Portal Scaffolder module, enabling the new Content
Development fields alongside the old Portal Scaffolder fields causes `/create`
to fail. The module validates the full field registry, so the conflict also
affects templates that use none of the moved fields.

#### Upgrade both artifacts together

1. Save the deployed versions of both frontend artifacts and a copy of the
   current host configuration for rollback.
2. Deploy matching `@ansible/plugin-content-development` and
   `@ansible/portal-scaffolder` artifacts from the same release or source
   revision in one rollout. For existing overrides of the eight moved fields,
   change the plugin ID in the extension IDs from `portal-scaffolder` to
   `content-development` and keep the field names and override values.
3. Verify `/create` using the checks below.

#### Upgrade the artifacts separately

Before the first rollout, record the deployed versions, retain access to the
previous frontend artifacts, and save a copy of the current host configuration
for rollback.

If the older `@ansible/portal-scaffolder` artifact must stay installed, apply
the following overrides in the same rollout that enables the new
`@ansible/plugin-content-development` artifact. In `app-config.yaml`, merge
these entries into the existing `app.extensions` list and replace any entries
for the same IDs. In that rollout, carry any existing overrides for the moved
fields from the saved configuration to the corresponding `content-development`
IDs. Keep the field names and override values, including explicit `false`
values.

```yaml
app:
  extensions:
    - scaffolder-form-field:portal-scaffolder/AdditionalBuildStepsPicker: false
    - scaffolder-field:portal-scaffolder/AdditionalBuildStepsPicker: false
    - scaffolder-form-field:portal-scaffolder/BaseImagePicker: false
    - scaffolder-field:portal-scaffolder/BaseImagePicker: false
    - scaffolder-form-field:portal-scaffolder/EEFileNamePicker: false
    - scaffolder-field:portal-scaffolder/EEFileNamePicker: false
    - scaffolder-form-field:portal-scaffolder/EETagsPicker: false
    - scaffolder-field:portal-scaffolder/EETagsPicker: false
    - scaffolder-form-field:portal-scaffolder/FileUploadPicker: false
    - scaffolder-field:portal-scaffolder/FileUploadPicker: false
    - scaffolder-form-field:portal-scaffolder/MCPServersPicker: false
    - scaffolder-field:portal-scaffolder/MCPServersPicker: false
    - scaffolder-form-field:portal-scaffolder/PackagesPicker: false
    - scaffolder-field:portal-scaffolder/PackagesPicker: false
    - scaffolder-form-field:portal-scaffolder/ScmSelector: false
    - scaffolder-field:portal-scaffolder/ScmSelector: false
```

Verify `/create` with the temporary overrides in place. When you deploy the
matching Portal Scaffolder artifact, remove the temporary `portal-scaffolder`
entries and keep the migrated `content-development` overrides. Verify `/create`
again after the rollout.

#### Roll back both artifacts together

Restore the previous artifact pair and the saved host configuration in one
rollout. Restoring the configuration removes any temporary disable entries
and restores overrides for the old `portal-scaffolder` IDs. If Content
Development was absent before the upgrade, remove its new artifact as part
of the rollback. Verify `/create` again after the host reloads.

#### Verify Scaffolder after each rollout

- Open `/create` and start a generic template. Confirm that its form loads.
- Start an EE definition template that uses enabled pickers. Confirm that the
  pickers render and that you can advance to the review step.
- If you enabled `ansible.ee.usePopupOAuth`, authenticate with GitHub and
  GitLab during EE publishing. Confirm the popup returns to the same wizard
  step with the form values preserved, then submit and verify that the native
  task page opens.

## Exporting for a dynamic host

From the repository root, run:

```console
yarn workspace @ansible/plugin-content-development export-dynamic --clean
```

Install the resulting frontend artifact through the host's native dynamic
plugin configuration. Export the host and contributors from matching source
revisions so the host includes the entity-workflow contract. This feature
package is separate from the SDK npm publication allowlist.
