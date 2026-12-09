import { usePageAccess } from '@ansible/portal-extension-host/alpha';
import { coreExtensionData } from '@backstage/frontend-plugin-api';
import { Progress } from '@backstage/core-components';
import type { NavigationItemConfig } from './navigationItems';
import {
  appTreeApiRef,
  configApiRef,
  useApi,
} from '@backstage/frontend-plugin-api';
import { Content, InfoCard } from '@backstage/core-components';
import Typography from '@material-ui/core/Typography';
import Box from '@material-ui/core/Box';
import { Navigate } from 'react-router-dom';
import { resolveLandingDestination } from './landingDestination';
import ansibleLogo from './assets/ansible-logo.png';

/** Root routing is host-owned; contributor pages retain their own access checks. */
export function PortalLandingPage() {
  const config = useApi(configApiRef);
  const appTree = useApi(appTreeApiRef);
  const pages = Array.from(appTree.getTree().tree.nodes.values());
  const configured = config.getOptional<NavigationItemConfig[]>(
    'portal.navigation.items',
  );
  const configuredLinks =
    configured?.flatMap(entry =>
      'children' in entry ? entry.children : [entry],
    ) ?? [];
  const paths = [
    config.getOptionalString('portal.landingPage') ?? '/create',
    ...configuredLinks.map(link =>
      link.page
        ? pages
            .find(page => page.spec.id === link.page)
            ?.instance?.getData(coreExtensionData.routePath)
        : link.path,
    ),
  ];
  const candidates = paths.flatMap(path => {
    if (!path || !resolveLandingDestination(appTree, path)) return [];
    const page = pages.find(node =>
      resolveLandingDestination(appTree, path, new Set([node.spec.id])),
    );
    return page ? [{ path, id: page.spec.id }] : [];
  });
  const access = usePageAccess(candidates.map(candidate => candidate.id));
  // Wait only for a higher-priority unresolved candidate, never unrelated pages.
  const destination = candidates.find(
    candidate =>
      access.allowed.has(candidate.id) || access.pending.has(candidate.id),
  );
  if (destination && access.pending.has(destination.id)) return <Progress />;

  if (destination) return <Navigate to={destination.path} replace />;

  return (
    <Content>
      <InfoCard
        title={
          <Box display="flex" alignItems="center" gridGap={16}>
            <img src={ansibleLogo} alt="Ansible" width={48} height={48} />
            <span>Welcome to Automation Portal</span>
          </Box>
        }
      >
        <Typography paragraph>
          {access.error
            ? 'Page access could not be verified. Please try again or contact your administrator.'
            : 'No accessible landing page is available. Choose an available destination from the sidebar, or contact your administrator if none are listed.'}
        </Typography>
      </InfoCard>
    </Content>
  );
}
