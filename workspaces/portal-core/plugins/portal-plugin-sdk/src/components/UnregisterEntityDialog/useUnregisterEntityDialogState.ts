import {
  ANNOTATION_ORIGIN_LOCATION,
  getCompoundEntityRef,
  type CompoundEntityRef,
  type Entity,
} from '@backstage/catalog-model';
import { useApi } from '@backstage/core-plugin-api';
import { catalogApiRef } from '@backstage/plugin-catalog-react';
import { useCallback, useEffect, useState } from 'react';

/** Catalog state only. Owners retain navigation and feature-specific behavior. */
export type DialogState =
  | { type: 'loading' }
  | { type: 'error'; error: Error }
  | { type: 'bootstrap'; location: string; deleteEntity: () => Promise<void> }
  | { type: 'only-delete'; deleteEntity: () => Promise<void> }
  | {
      type: 'unregister';
      location: string;
      colocatedEntities: CompoundEntityRef[];
      unregisterLocation: () => Promise<void>;
      deleteEntity: () => Promise<void>;
    };

export function useUnregisterEntityDialogState(entity: Entity): DialogState {
  const catalogApi = useApi(catalogApiRef);
  const locationRef = entity.metadata.annotations?.[ANNOTATION_ORIGIN_LOCATION];
  const uid = entity.metadata.uid;
  const isBootstrap = locationRef === 'bootstrap:bootstrap';
  type Prerequisites = {
    entity: Entity;
    api: typeof catalogApi;
    error?: Error;
    value?: {
      location: Awaited<ReturnType<typeof catalogApi.getLocationByRef>>;
      colocatedEntities: Entity[];
    };
  };
  const [prerequisites, setPrerequisites] = useState<Prerequisites>();

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const [location, response] = locationRef
          ? await Promise.all([
              catalogApi.getLocationByRef(locationRef),
              catalogApi.getEntities({
                filter: {
                  [`metadata.annotations.${ANNOTATION_ORIGIN_LOCATION}`]:
                    locationRef,
                },
                fields: [
                  'kind',
                  'metadata.uid',
                  'metadata.name',
                  'metadata.namespace',
                ],
              }),
            ])
          : [undefined, { items: [] }];
        if (active)
          setPrerequisites({
            entity,
            api: catalogApi,
            value: { location, colocatedEntities: response.items },
          });
      } catch (error) {
        if (active)
          setPrerequisites({
            entity,
            api: catalogApi,
            error: error instanceof Error ? error : new Error(String(error)),
          });
      }
    }
    if (!isBootstrap) void load();
    return () => {
      active = false;
    };
  }, [catalogApi, entity, locationRef, isBootstrap]);

  const current =
    prerequisites?.entity === entity && prerequisites.api === catalogApi
      ? prerequisites
      : undefined;
  const unregisterLocation = useCallback(async () => {
    const location = current?.value?.location;
    if (!location) throw new Error('Catalog location is unavailable');
    await catalogApi.removeLocationById(location.id);
  }, [catalogApi, current]);
  const deleteEntity = useCallback(async () => {
    if (!uid) throw new Error('Catalog entity UID is unavailable');
    await catalogApi.removeEntityByUid(uid);
  }, [catalogApi, uid]);

  if (isBootstrap)
    return { type: 'bootstrap', location: locationRef, deleteEntity };
  if (current?.error) return { type: 'error', error: current.error };
  if (!current?.value) return { type: 'loading' };
  const { location, colocatedEntities } = current.value;
  if (!location || !locationRef) return { type: 'only-delete', deleteEntity };
  return {
    type: 'unregister',
    location: locationRef,
    colocatedEntities: colocatedEntities.map(getCompoundEntityRef),
    unregisterLocation,
    deleteEntity,
  };
}
