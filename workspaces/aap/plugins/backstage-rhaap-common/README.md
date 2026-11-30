# @ansible/backstage-rhaap-common

Welcome to the common package for the backstage-rhaap plugin!

_This plugin was created through the Backstage CLI_

## Legacy Git Repository frontend imports

The `./gitRepositoriesCatalog` and `./gitRepositoriesExtensions` entry points
forward to the matching `@ansible/portal-extension-api` subpaths. Frontend
consumers must install that SDK package; backend-only consumers do not need it.
The optional peer does not make the SDK optional when using these frontend APIs.

These forwards preserve the existing API reference objects and defaults. Build
the SDK, legacy package and consumers from the same repository revision. The
published alpha.1 SDK does not yet export these subpaths; matching version
numbers alone do not establish artifact compatibility. No package version is
changed here. External consumers need a coordinated SDK publication.
