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

The field validation layer is also available through
`createPortalScaffolderModule()` from `@ansible/portal-extension-host/alpha`.
Hosts can continue to use the existing `createPortalScaffolderPlugin()` wrapper.
Install a single field validation module or wrapper per host.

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

## Require AAP superuser access for registration

Source hosts can add the existing AAP superuser check to **Add template** and
direct visits to Catalog Import. Supply the same check to both modules in
the app's feature list. Keep the header configuration above.

```tsx
import { useIsSuperuser } from '@ansible/portal-plugin-sdk';
import {
  createPortalCatalogImportModule,
  createPortalScaffolderModule,
  createPortalTemplateUnregisterModule,
} from '@ansible/portal-scaffolder-module';
import catalogPlugin from '@backstage/plugin-catalog/alpha';
import catalogImportPlugin from '@backstage/plugin-catalog-import/alpha';
import scaffolderPlugin from '@backstage/plugin-scaffolder/alpha';

function useRegistrationAccess() {
  const { isSuperuser, loading, error } = useIsSuperuser();
  return { allowed: isSuperuser && !error, loading };
}

const features = [
  catalogPlugin,
  catalogImportPlugin,
  scaffolderPlugin,
  createPortalScaffolderModule({ useRegistrationAccess }),
  createPortalCatalogImportModule({ useRegistrationAccess }),
  createPortalTemplateUnregisterModule(catalogPlugin),
];
```

Both registration surfaces still require `catalog.entity.create`. A denied
superuser check on Catalog Import returns the visitor to the host's Templates
list. Catalog Import continues to use Backstage permissions for its API calls.

The optional unregister module uses the native Catalog dialog and
`catalog.entity.delete` check. On a Scaffolder card, open **Show template entity
details**, then **More actions → Unregister entity**. After success, the module
returns the user to Templates. Other entities follow the catalog's configured
unregister destination.

For RHDH native dynamic hosts, export each desired factory result as the
default feature of a host integration package. Use the
`frontend-plugin-module` Backstage role and the target plugin ID
(`scaffolder`, `catalog-import`, or `catalog`) in each package. Deploy the
configured Scaffolder module in place of the generic artifact and install the
Catalog Import module alongside the stock Catalog Import plugin. Install the
optional Catalog unregister module alongside stock Catalog.

## Keep legacy Self-service bookmarks

On a native frontend host with the wizard and Catalog permissions configured,
enable the redirect page and disable the old Portal Scaffolder Templates page.
The source Portal enables these entries by default.

```yaml
app:
  extensions:
    - page:portal-scaffolder/templates: false
    - page:scaffolder/legacy-self-service: true
```

The redirects resolve the host's Templates, wizard, Catalog details, task, and
Catalog Import routes. The import bookmark uses the same host registration
check as **Add template**, along with `catalog.entity.create`. Collection and
repository pages retain their own mounts.

With the bookmark page enabled, the native Content Management plugin contributes
EE Definitions, filtered Templates, and Controller picker redirects. The native
AAP automation module contributes the legacy Controller wizard prefill. The
source app and dynamic hosts get these mappings when they install the owning
features. The generic bookmarks also work with neither contribution installed.

Leave the old mounts in place on Janus hosts. Their legacy listener directs
default `/create/templates/:namespace/:templateName` links through the legacy
permission-filtered wizard until the host moves to the native frontend system.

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
