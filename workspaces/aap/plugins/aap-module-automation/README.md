# AAP automation module for Scaffolder

Install `@ansible/plugin-aap-module-automation/alpha` with Backstage's native
Scaffolder and the AAP authentication API. The module contributes
`PortalResourcePicker`, `AAPResourcePicker`, `ansible.aap-user-token`, and the
AAP Sync Now action.

## Shared resource picker

Use `ui:field: PortalResourcePicker` with a `ui:options.variant`. The native
extension ID is `scaffolder-form-field:scaffolder/portal-resource-picker`.
Legacy hosts can register the `PortalResourcePickerExtension` export under the
AAP module's frontend package before loading migrated templates.

```yaml
aapHostName:
  title: AAP URL
  type: object
  ui:field: PortalResourcePicker
  ui:options:
    variant: aap-url
```

`aap-url` displays the URL from the existing AAP autocomplete endpoint and
selects it when it is the only result. The seed action takes the destination
from backend configuration. Other variants are `collections`, `aap-inventory`,
`aap-organization`, `aap-scm-credential`, `aap-credentials`,
`aap-instance-groups`, `aap-labels`, and `aap-execution-environment`. Pass
`ui:options.organizationId` for the execution environment lookup.

Keep the old field available while legacy templates migrate. Hosts with explicit
extension configuration use `scaffolder-field:scaffolder/aap-resource-picker`
and `scaffolder-form-field:scaffolder/aap-resource-picker` for that field.

Native AAP templates should opt into the `ansible.aap-user-token` form decorator.
It passes the signed-in user's token only as the `aapToken` task secret. Generic
templates may omit the decorator. For templates that still use
`AAPTokenField`, follow the [token migration](../../../../docs/features/job-templates.md#aap-oauth-token-in-native-scaffolder).

## Legacy picker package

For a host using the legacy frontend, export the same sources with a
Scalprum-capable RHDH CLI (verified with 1.10.8). Run this in a separate build
checkout or staging directory to keep the native package intact.

```sh
rhdh-cli plugin export --no-generate-module-federation-assets --scalprum-config legacy-scalprum.json
```

Use the resulting Scalprum package for the legacy `scaffolderFieldExtensions`
registration. The local presets expect the packed archive named
`ansible-plugin-aap-module-automation-dynamic-2.4.0-beta.1-legacy.tgz` in the
installer's `local-plugins/portal/` directory. For Bootc, include the extracted
package at `ansible-plugins/ansible-plugin-aap-module-automation` in the plugin
payload. The native token decorator runs on the native Scaffolder frontend.

## Legacy resource picker registration

Legacy hosts that register `AAPResourcePickerExtension` should import it from
`@ansible/plugin-aap-module-automation`. For RHDH legacy dynamic configuration,
register that export under the installed AAP module's frontend package and
remove the old registration under `ansible.portal-scaffolder`.
Template field names stay the same.

### Migrating legacy picker fields

`AAPResourcePicker` and `CollectionsPicker` are deprecated. Existing templates
can keep their field names during deprecation. When updating templates you own,
use `ui:field: PortalResourcePicker` with `ui:options.variant` matching the
resource (for example, `aap-inventory` or `collections`). The legacy fields
write a debug message when mounted to point template authors at the replacement.
