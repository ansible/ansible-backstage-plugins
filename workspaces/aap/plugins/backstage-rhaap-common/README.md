# @ansible/backstage-rhaap-common

Temporary frontend compatibility package. AAP backend consumers use aap-common,
aap-node and an explicitly installed aap-backend. Content Management owns Git
repository APIs, content permissions and Collection models; Content Development
owns EE build orchestration.

Only the legacy Git repository API, permission and SCM-error subpaths remain.
They forward the existing owner objects for the Content Development browsing
pages that still consume them. Keep matching owner artifacts available and retain
these forwards until those pages migrate. Frontend installations using the Git
forwards need the matching automation-content frontend package; backend-only
installations no longer need this package. No new consumer should import it.

Backend/client/configuration exports and the unused legacy EE lock are removed.
The active EE catalog provider and durable lock remain in Content Management.
The root export is empty. Complete package deletion follows removal of the
remaining frontend callers; this change does not silently break those callers.
