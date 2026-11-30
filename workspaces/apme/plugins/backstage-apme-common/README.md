## Repository identity and settings

APME owns the existing repository normalization and project lookup helpers.
Use `./catalogEntity` for entity-derived values and `./normalizeRepoUrl` for URL
normalization. Both use the same local `repositoryIdentity` implementation.
Use `./permissions` for the unchanged `ansible.settings.view` /
`ansible.settings.edit` resource permissions scoped to `ansible-settings` and capability `apme`.

These entry points are browser/backend safe. Content Management's
`@ansible/plugin-automation-content` owns the canonical Git repository extension
and cache APIs. APME keeps private compatibility adapters for the existing API IDs
alongside its generic Portal contributions. Backend SCM clients and token
resolution come from `@ansible/portal-plugin-node`. No APME package imports or
embeds `backstage-rhaap-common`.

Dev Spaces link policy stays in APME's frontend helpers, including its default
branch, visibility and post-push decisions. It uses only generic repository URL
utilities from the Portal SDK. No content-development helper dependency or embed
is required. The retired legacy config-reading helper had no repository callers;
the content scaffolder's independent helper remains unchanged.
