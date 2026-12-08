import {
  ApiBlueprint,
  createFrontendPlugin,
  type FrontendPlugin,
} from '@backstage/frontend-plugin-api';
import {
  compatWrapper,
  convertLegacyRouteRef,
} from '@backstage/core-compat-api';
import { createPortalScaffolderPage } from '@ansible/portal-extension-host/alpha';
import { portalScaffolderRoutePaths } from '@ansible/portal-scaffolder-common';
import { AAPApis } from './apis';
import { nativeScaffolderTemplateRouteRef, rootRouteRef } from './routes';
import HomeIcon from '@material-ui/icons/Home';

/** Native discovery and lifecycle around the existing Portal wizard. */
const portalScaffolderPlugin: FrontendPlugin = createFrontendPlugin({
  pluginId: 'portal-scaffolder',
  title: 'Templates',
  icon: <HomeIcon />,
  routes: {
    root: convertLegacyRouteRef(rootRouteRef),
  },
  externalRoutes: { nativeTemplate: nativeScaffolderTemplateRouteRef },
  extensions: [
    ApiBlueprint.make({ name: 'aap', params: define => define(AAPApis) }),
    createPortalScaffolderPage({
      path: portalScaffolderRoutePaths.root,
      routeRef: convertLegacyRouteRef(rootRouteRef),
      loader: async fields => {
        const { NativeScaffolderPage } = await import(
          './components/NativeScaffolderPage'
        );
        return compatWrapper(<NativeScaffolderPage declarations={fields} />);
      },
    }),
  ],
});
export default portalScaffolderPlugin;
