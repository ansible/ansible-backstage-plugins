import { registrySyncEvents } from '../../api';
import { invalidateCollections } from '../CollectionsCatalog/collectionsInvalidation';
import { gitReposCache } from '../GitRepositories/gitReposCache';

export const catalogSyncEvents = new EventTarget();

export function refreshUnifiedCatalog() {
  invalidateCollections();
  gitReposCache.invalidateFetchedData();
  catalogSyncEvents.dispatchEvent(new Event('settled'));
}

export function refreshUnifiedRegistries() {
  registrySyncEvents.dispatchEvent(new Event('settled'));
}
