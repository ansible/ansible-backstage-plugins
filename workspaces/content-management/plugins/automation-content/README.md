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
