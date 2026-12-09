# Native self-service

Backstage Scaffolder provides Templates, Tasks, and the launch wizard at
`/create`. Content Development contributes EE authoring fields, the AAP
automation module contributes Controller fields and authentication, and Content
Management serves EE Images, EE Definitions, Collections, and Git Repositories.

## Upgrade from Portal Scaffolder

1. On the RHDH native frontend system, install stock Scaffolder, Catalog, and
   Catalog Import alongside Portal Core. Install the Content Management,
   Content Development, AAP, and APME features your deployment uses.
2. Configure [AAP template access and registration](../next/portal-sdk-nfs-composition.md#aap-template-access-in-native-catalog-and-scaffolder)
   before switching traffic to the native pages. This includes
   `ansible.rhaap.enforceTemplateAccess`, the AAP template-access frontend
   feature, and the host's superuser check for Catalog Import.
3. Remove the `@ansible/portal-scaffolder` artifact and any Janus configuration
   under `dynamicPlugins.frontend.ansible.portal-scaffolder`. Remove app
   extension overrides for its page and listeners. If you customized an EE
   field, carry its override to the `content-development` extension ID.
4. To retain `/self-service` bookmarks, enable
   `page:scaffolder/legacy-self-service` from the surviving
   [Scaffolder module](https://github.com/ansible/ansible-backstage-plugins/blob/main/workspaces/portal-core/plugins/portal-scaffolder-module/README.md#keep-legacy-self-service-bookmarks).
   The source app enables it by default.
5. Migrate templates that still declare `AAPTokenField` to the
   [AAP form decorator](../features/job-templates.md#aap-oauth-token-in-native-scaffolder).
   The decorator supplies the signed-in user's token as the `aapToken` task secret.

The shared `@ansible/portal-scaffolder-common` and
`@ansible/portal-scaffolder-react` libraries and the
`@ansible/portal-scaffolder-module` native adapter remain available.
