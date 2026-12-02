import { act, renderHook, waitFor } from '@testing-library/react';
import { type Entity } from '@backstage/catalog-model';

const mockCatalogApi = {
  getLocationByRef: jest.fn(),
  getEntities: jest.fn(),
  removeLocationById: jest.fn(),
  removeEntityByUid: jest.fn(),
};
jest.mock('@backstage/core-plugin-api', () => ({
  ...jest.requireActual('@backstage/core-plugin-api'),
  useApi: () => mockCatalogApi,
}));
import { useUnregisterEntityDialogState } from './useUnregisterEntityDialogState';

const makeEntity = (name: string, origin?: string): Entity => ({
  apiVersion: 'backstage.io/v1alpha1',
  kind: 'Component',
  metadata: {
    name,
    namespace: 'default',
    uid: `uid-${name}`,
    annotations: origin
      ? { 'backstage.io/managed-by-origin-location': origin }
      : {},
  },
});
const origin = 'url:https://example.com/catalog.yaml';
beforeEach(() => {
  jest.resetAllMocks();
  mockCatalogApi.getLocationByRef.mockResolvedValue({
    id: 'location-id',
    type: 'url',
    target: origin,
  });
  mockCatalogApi.getEntities.mockResolvedValue({
    items: [makeEntity('colocated')],
  });
  mockCatalogApi.removeEntityByUid.mockResolvedValue(undefined);
  mockCatalogApi.removeLocationById.mockResolvedValue(undefined);
});
it('keeps bootstrap locations protected from unregister while allowing explicit entity deletion', async () => {
  const { result } = renderHook(() =>
    useUnregisterEntityDialogState(
      makeEntity('bootstrap', 'bootstrap:bootstrap'),
    ),
  );
  expect(result.current.type).toBe('bootstrap');
  const state = result.current;
  if (state.type !== 'bootstrap')
    throw new Error('Expected protected location');
  await state.deleteEntity();
  expect(mockCatalogApi.removeEntityByUid).toHaveBeenCalledWith(
    'uid-bootstrap',
  );
  expect(mockCatalogApi.getLocationByRef).not.toHaveBeenCalled();
  expect(mockCatalogApi.removeLocationById).not.toHaveBeenCalled();
});
it('reports loading until the catalog prerequisites settle', async () => {
  mockCatalogApi.getLocationByRef.mockReturnValue(new Promise(() => {}));
  const entity = makeEntity('waiting', origin);
  const { result } = renderHook(() => useUnregisterEntityDialogState(entity));
  expect(result.current.type).toBe('loading');
});
it('loads the location and affected entities, then unregisters the selected location', async () => {
  const entity = makeEntity('registered', origin);
  const { result } = renderHook(() => useUnregisterEntityDialogState(entity));
  await waitFor(() => expect(result.current.type).toBe('unregister'));
  const state = result.current;
  if (state.type !== 'unregister')
    throw new Error('Expected registered location');
  expect(state.colocatedEntities).toEqual([
    { kind: 'Component', namespace: 'default', name: 'colocated' },
  ]);
  expect(mockCatalogApi.getEntities).toHaveBeenCalledWith({
    filter: {
      'metadata.annotations.backstage.io/managed-by-origin-location': origin,
    },
    fields: ['kind', 'metadata.uid', 'metadata.name', 'metadata.namespace'],
  });
  await state.unregisterLocation();
  expect(mockCatalogApi.removeLocationById).toHaveBeenCalledWith('location-id');
  expect(mockCatalogApi.removeEntityByUid).not.toHaveBeenCalled();
});
it('offers entity deletion when its location is no longer registered', async () => {
  mockCatalogApi.getLocationByRef.mockResolvedValue(undefined);
  const entity = makeEntity('unregistered', origin);
  const { result } = renderHook(() => useUnregisterEntityDialogState(entity));
  await waitFor(() => expect(result.current.type).toBe('only-delete'));
  const state = result.current;
  if (state.type !== 'only-delete') throw new Error('Expected entity deletion');
  await state.deleteEntity();
  expect(mockCatalogApi.removeEntityByUid).toHaveBeenCalledWith(
    'uid-unregistered',
  );
});
it('does not query location membership when no origin annotation exists', async () => {
  const entity = makeEntity('standalone');
  const { result } = renderHook(() => useUnregisterEntityDialogState(entity));
  await waitFor(() => expect(result.current.type).toBe('only-delete'));
  expect(mockCatalogApi.getLocationByRef).not.toHaveBeenCalled();
  expect(mockCatalogApi.getEntities).not.toHaveBeenCalled();
});
it.each(['location', 'entities'])(
  'reports a failed %s lookup',
  async lookup => {
    const error = new Error('Catalog unavailable');
    if (lookup === 'location')
      mockCatalogApi.getLocationByRef.mockRejectedValue(error);
    else mockCatalogApi.getEntities.mockRejectedValue(error);
    const entity = makeEntity('failed', origin);
    const { result } = renderHook(() => useUnregisterEntityDialogState(entity));
    await waitFor(() =>
      expect(result.current).toEqual({ type: 'error', error }),
    );
  },
);
it('ignores a late lookup for a previously selected entity', async () => {
  let completeOld: (value: { id: string }) => void = () => {};
  mockCatalogApi.getLocationByRef.mockReturnValueOnce(
    new Promise(resolve => {
      completeOld = resolve;
    }),
  );
  const first = makeEntity('first', 'url:https://example.com/first.yaml');
  const second = makeEntity('second', 'url:https://example.com/second.yaml');
  const { result, rerender } = renderHook(
    ({ entity }) => useUnregisterEntityDialogState(entity),
    { initialProps: { entity: first } },
  );
  rerender({ entity: second });
  await waitFor(() => expect(result.current.type).toBe('unregister'));
  await act(async () => completeOld({ id: 'obsolete-location' }));
  const state = result.current;
  if (state.type !== 'unregister') throw new Error('Expected current location');
  expect(state.location).toBe('url:https://example.com/second.yaml');
  await state.unregisterLocation();
  expect(mockCatalogApi.removeLocationById).toHaveBeenCalledWith('location-id');
});
it('refuses deletion without a catalog UID', async () => {
  const entity = makeEntity('missing-uid');
  delete entity.metadata.uid;
  const { result } = renderHook(() => useUnregisterEntityDialogState(entity));
  await waitFor(() => expect(result.current.type).toBe('only-delete'));
  const state = result.current;
  if (state.type !== 'only-delete') throw new Error('Expected entity deletion');
  await expect(state.deleteEntity()).rejects.toThrow(
    'Catalog entity UID is unavailable',
  );
  expect(mockCatalogApi.removeEntityByUid).not.toHaveBeenCalled();
});
