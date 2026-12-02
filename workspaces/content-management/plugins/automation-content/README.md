# @ansible/plugin-automation-content

## Git repository compatibility APIs

The `gitRepositoriesExtensions` and `gitRepositoriesCatalog` subpaths own the
legacy Git browsing APIs. Old-common forwards preserve the same API objects and
IDs during the frontend migration. These feature-specific definitions are not
Portal SDK exports. Build and deploy the owner and legacy facade from matching
repository revisions; versions are unchanged.

## EE definition browsing

This plugin owns saved EE definition lists and detail pages under
`/content/ee/definitions`. The row menu and detail Actions menu render generic
Portal SDK contributions. Content Development contributes the Build workflow
when installed. Browsing has no dependency on that feature package and does not
construct its launch URL. Download and View in source remain browsing actions.

### Saved EE definitions frontend requirement

Saved EE definition browsing and its build workflow require the New Frontend
System (NFS), including RHDH's NFS frontend. Install the Automation Content
native frontend entry point for browsing and Content Development's native entry
point for builds. Legacy EE URLs are redirects to the native Definitions page.
A legacy host configured only with `dynamicRoutes` must migrate to NFS before
adopting this EE browsing migration. No new legacy routable extension is provided.
