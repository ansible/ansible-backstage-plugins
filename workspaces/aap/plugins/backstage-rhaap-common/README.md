# @ansible/backstage-rhaap-common

Temporary frontend compatibility package. AAP backend consumers use aap-common,
aap-node and an explicitly installed aap-backend. Content Management owns Git
repository APIs, content permissions and Collection models; Content Development
owns EE build orchestration.

Only the legacy Git repository API, permission and SCM-error subpaths remain.
The repository's browsing pages use their owners directly. Existing consumers
of the Git forwards need the matching automation-content frontend package.

Backend/client/configuration exports and the unused legacy EE lock are removed.
The active EE catalog provider and durable lock remain in Content Management.
The root export is empty. Complete deletion follows a separate review of
consumers of those remaining frontend exports.
