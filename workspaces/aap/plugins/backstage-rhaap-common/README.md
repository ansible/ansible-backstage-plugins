# @ansible/backstage-rhaap-common

Deprecated compatibility package. New AAP code uses aap-common, aap-node and
an explicitly installed aap-backend. Remaining content code is migrated by the
following owner-specific PRs in this stack.

## Legacy frontend compatibility

Git repository API definitions belong to Content Management in
`@ansible/plugin-automation-content/gitRepositoriesExtensions` and
`@ansible/plugin-automation-content/gitRepositoriesCatalog`. Legacy subpaths
forward the exact same API objects, preserving their identifiers and defaults.
Frontend installations using these forwards require the content frontend package;
backend-only consumers do not. Build these packages from matching repository
revisions and deploy them together. Package versions are unchanged.

The browsing UI migration is coordinated with the Content Management frontend
work. This compatibility surface is temporary, not a generic SDK contract.
