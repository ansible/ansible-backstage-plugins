# @ansible/portal-scaffolder-module

Optional frontend module for the stock Backstage Scaffolder. It validates field
names, rejects duplicate registrations and reserved built-in collisions, and
preserves the stock Templates/Tasks page, routes, values and validators.
It does not add a page or require a different Scaffolder plugin ID.

## Source hosts

```tsx
import scaffolderPlugin from '@backstage/plugin-scaffolder/alpha';
import portalScaffolderModule from '@ansible/portal-scaffolder-module';

const features = [scaffolderPlugin, portalScaffolderModule];
```

The same module can be created with `createPortalScaffolderModule()` from
`@ansible/portal-extension-host/alpha`. The existing
`createPortalScaffolderPlugin()` wrapper remains supported. Choose one approach.

## RHDH native dynamic hosts

Build the module with the compatible Portal SDK revision and export it:

```bash
yarn workspace @ansible/portal-scaffolder-module export-dynamic --clean
```

Install the resulting `dist-dynamic` artifact alongside Portal Core and the
host's stock Scaffolder. Its default export is a frontend module, discovered by
RHDH 2.1. No extra Templates page or legacy mount-point configuration is needed.
The module is ignored if Scaffolder is absent. It is included in the coordinated
SDK npm preview release as an optional host integration. Contributor plugins
should depend on the SDK contracts they use, not on this host module.

## Move registration into the Create header

With Portal Core, Scaffolder, and Catalog Import installed, add the following
entries to the host's `app-config.yaml`:

```yaml
app:
  routes:
    bindings:
      scaffolder.registerComponent: portal.disabledScaffolderRegistration
  extensions:
    - plugin-header-action:scaffolder/register-existing-component: true
```

Keep the **Add template** action above Sync Now if both actions are listed in
`app.extensions`. The action appears on the Templates list for users with
`catalog.entity.create` and links to the host's Catalog Import page.
The route binding suppresses the stock button below the tabs. Portal Core
provides the intentionally unmounted route because the native router in this
Backstage version falls back to the default target when the binding is `false`.
Remove both entries together to restore the stock placement.

## Preserve an existing host override

Keep Portal Core installed, and omit this optional module artifact. If it was
previously enabled, remove or disable its dynamic-plugin installation entry and
restart the host. In a source host, omit the module from `features`. Portal Core
itself exports no Scaffolder API override, so the host's existing implementation
remains selected regardless of Portal Core's load order.

Do not disable `api:scaffolder/form-fields` through `app.extensions`: that disables
the selected API, rather than restoring a previous implementation. To adopt Portal
validation, first reconcile it with the host's custom behavior and install one
API override owner. Installing competing modules makes selection order-dependent.
Opting out also opts out of the Portal duplicate/reserved-name checks.
