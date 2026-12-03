# AAP automation module for Scaffolder

Install `@ansible/plugin-aap-module-automation/alpha` with Backstage's native
Scaffolder and the AAP authentication API. The module contributes
`AAPResourcePicker`, `ansible.aap-user-token`, and the AAP Sync Now action.

Upgrade the module and `@ansible/portal-scaffolder` together if both are
installed so each native field and decorator has a single registration.
Templates still use `ui:field: AAPResourcePicker`. Hosts that configure field
extensions by ID should use `scaffolder-field:scaffolder/aap-resource-picker`
and `scaffolder-form-field:scaffolder/aap-resource-picker`.

Native AAP templates should opt into the `ansible.aap-user-token` form decorator.
It passes the signed-in user's token only as the `aapToken` task secret. Generic
templates may omit the decorator. Existing legacy hosts can continue using the
`AAPTokenFieldExtension` export from `@ansible/portal-scaffolder`.

## Legacy resource picker registration

Legacy hosts that register `AAPResourcePickerExtension` should import it from
`@ansible/plugin-aap-module-automation`. For RHDH legacy dynamic configuration,
register that export under the installed AAP module's frontend package and
remove the old registration under `ansible.portal-scaffolder`.
Template field names stay the same.
