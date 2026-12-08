import {
  appTreeApiRef,
  coreExtensionData,
  createExternalRouteRef,
  useApi,
  useRouteRef,
} from '@backstage/frontend-plugin-api';

const scaffolderRootRouteRef = createExternalRouteRef({
  defaultTarget: 'scaffolder.root',
});

/** Resolve the configured Templates list path without matching wizard routes. */
export function useTemplatesPath() {
  const scaffolderRoot = useRouteRef(scaffolderRootRouteRef);
  const { tree } = useApi(appTreeApiRef).getTree();
  const templatesPath = tree.nodes
    .get('sub-page:scaffolder/templates')
    ?.instance?.getData(coreExtensionData.routePath);

  if (!scaffolderRoot || templatesPath === undefined) return undefined;
  const root = scaffolderRoot();
  let end = root.length;
  while (root[end - 1] === '/') end -= 1;
  const rootPath = root.slice(0, end);
  const subPagePath = templatesPath.replace(/^\/+/, '');
  return subPagePath ? `${rootPath}/${subPagePath}` : rootPath || '/';
}
