import {
  appTreeApiRef,
  coreExtensionData,
  type ExternalRouteRef,
  useApi,
  useRouteRef,
} from '@backstage/frontend-plugin-api';

/** Resolve the wizard only when the native Templates subpage is mounted. */
export function useNativeTemplateRoute(
  routeRef: ExternalRouteRef<{ namespace: string; templateName: string }>,
) {
  const route = useRouteRef(routeRef);
  const { tree } = useApi(appTreeApiRef).getTree();
  const templatesPath = tree.nodes
    .get('sub-page:scaffolder/templates')
    ?.instance?.getData(coreExtensionData.routePath);
  return templatesPath === undefined ? undefined : route;
}
