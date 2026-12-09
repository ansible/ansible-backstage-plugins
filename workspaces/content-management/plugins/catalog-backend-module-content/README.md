# Content catalog module

This package owns PAH/Git discovery, parsing, synchronization, file and CI-status
routes. Its default loader installs the content module and the EE catalog
provider, including the durable registration lock already owned by Content
Management. Install it alongside the AAP catalog module. The combined RHAAP
facade has been removed; follow the [catalog migration guide](../../../../docs/plugins/catalog.md)
when replacing that artifact.
No content-contributor configuration is required; the old contributor subpath
forwards to the default loader.

The host retains the AAP organization resolver and combined status API. Owners
exchange read-only status through the SDK registry. Both router mount orders
preserve the combined response, and standalone content installations retain
their supported content-only response.

The PAH client retains `ansible.rhaap.*` connection settings, request errors,
TLS, pagination and scheduling. Provider configuration prefers the scoped
`catalog.providers.content` root with the supported legacy rhaap fallback.
IAAPService supplies Controller operations only. Custom hosts that previously
overrode its PAH methods inject the content-owned PAH service when constructing
content providers directly.

EE creation, editing and build orchestration belong to Content Development.
Its existing scaffolder backend package registers the build route at the
unchanged `POST /api/catalog/ansible/ee/build` URL. The portal already installs
that default loader. Catalog-only static hosts add its `/ee-build` entry instead.
Use one installation path and replace the old catalog artifact in the same
update, before restart, so only one build route is registered.

The catalog backend plugin supplies the URL namespace, while this Content
Management module supplies the EE provider and does not dispatch build pipelines.
The `@ansible/plugin-scaffolder-backend-module-content-development/ee-build`
entry is for direct static host composition. The current RHDH dynamic installer loads the full Content
Development module; installation options are documented in the
[Content Development module README](../../../content-development/plugins/scaffolder-backend-module-content-development/README.md).

Custom hosts can use `createContentCatalogModule('content')` or this package's
`createRouter` with content-owned providers. AAP-specific helpers stay in the AAP
catalog. Feature plugins must not import another feature's implementation;
explicit host composition combines the owners. The migration guide documents
source and dynamic installation details. When composing public routers, the Content router retains the legacy
status URL by default, regardless of SDK registry presence. The AAP module loader
explicitly opts into legacy routing; the public AAP router does not. An AAP-only custom host can set `includeLegacyStatusRoute: true` on the
AAP router; when both owners are present, select only one legacy route owner.
For combined AAP and Content payloads, supply a shared SDK registry and register
the Content status source as described in the catalog guide.
