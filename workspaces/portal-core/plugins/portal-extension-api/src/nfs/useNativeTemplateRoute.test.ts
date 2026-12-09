import {
  coreExtensionData,
  createExternalRouteRef,
  useApi,
  useRouteRef,
} from '@backstage/frontend-plugin-api';
import { renderHook } from '@testing-library/react';
import { useNativeTemplateRoute } from './useNativeTemplateRoute';

jest.mock('@backstage/frontend-plugin-api', () => ({
  ...jest.requireActual('@backstage/frontend-plugin-api'),
  useApi: jest.fn(),
  useRouteRef: jest.fn(),
}));

const routeRef = createExternalRouteRef({
  params: ['namespace', 'templateName'],
});
const wizard = () => '/workflows/templates/default/example';

function setTemplatesNode(node?: {
  instance?: { getData: () => string | undefined };
}) {
  const nodes = new Map([['sub-page:scaffolder/templates', node]]);
  jest.mocked(useApi).mockReturnValue({ getTree: () => ({ tree: { nodes } }) });
}

it('exposes the wizard route when the native templates page is mounted', () => {
  const getData = jest.fn().mockReturnValue('/workflows/templates');
  setTemplatesNode({ instance: { getData } });
  jest.mocked(useRouteRef).mockReturnValue(wizard);

  const { result } = renderHook(() => useNativeTemplateRoute(routeRef));
  expect(getData).toHaveBeenCalledWith(coreExtensionData.routePath);
  expect(result.current).toBe(wizard);
});

it.each([
  ['absent', undefined],
  ['disabled', {}],
  ['missing its route output', { instance: { getData: () => undefined } }],
] as const)(
  'hides the wizard when the native templates page is %s',
  (_label, node) => {
    setTemplatesNode(node);
    jest.mocked(useRouteRef).mockReturnValue(wizard);

    const { result } = renderHook(() => useNativeTemplateRoute(routeRef));
    expect(result.current).toBeUndefined();
  },
);

it('hides the wizard when the external route is unbound', () => {
  setTemplatesNode({ instance: { getData: () => '/workflows/templates' } });
  jest.mocked(useRouteRef).mockReturnValue(undefined);

  const { result } = renderHook(() => useNativeTemplateRoute(routeRef));
  expect(result.current).toBeUndefined();
});
