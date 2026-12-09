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
  const access = usePageAccess(pages.map(page => page.spec.id));
  const configured = config.getOptional<NavigationItemConfig[]>(
    'portal.navigation.items',
  );
  const preferred = resolveLandingDestination(
    appTree,
    config.getOptionalString('portal.landingPage'),
    access.allowed,
  );
  const configuredLinks =
    configured?.flatMap(entry =>
      'children' in entry ? entry.children : [entry],
    ) ?? [];
  const fallback = configuredLinks
    .map(link => {
      const path = link.page
        ? pages
            .find(page => page.spec.id === link.page)
            ?.instance?.getData(coreExtensionData.routePath)
        : link.path;
      return path
        ? resolveLandingDestination(appTree, path, access.allowed)
        : undefined;
    })
    .find(Boolean);
  const destination = preferred ?? fallback;

  if (access.loading) return <Progress />;

  if (destination) return <Navigate to={destination} replace />;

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
