// This plugin reads from config paths already declared by other plugins:
//   - ansible.rhaap.baseUrl and ansible.rhaap.token — declared in @ansible/aap-node
//   - catalog.providers.aap[env].orgs (or legacy rhaap fallback)
//     — declared in @ansible/backstage-plugin-catalog-backend-module-aap
// No additional config schema declarations are needed here.
export interface Config {}
