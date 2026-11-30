# @ansible/plugin-automation-content

## Git repository compatibility APIs

The `gitRepositoriesExtensions` and `gitRepositoriesCatalog` subpaths own the
legacy Git browsing APIs. Old-common forwards preserve the same API objects and
IDs during the frontend migration. These feature-specific definitions are not
Portal SDK exports. Build and deploy the owner and legacy facade from matching
repository revisions; versions are unchanged.
