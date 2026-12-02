import { useCallback, useEffect, useRef, useState } from 'react';
import { Entity, stringifyEntityRef } from '@backstage/catalog-model';
import { useApi } from '@backstage/core-plugin-api';
import { usePermission } from '@backstage/plugin-permission-react';
import { executionEnvironmentsBuildPermission } from './permissions';
import { catalogApiRef } from '@backstage/plugin-catalog-react';
import { scmAuthApiRef } from '@backstage/integration-react';
import { useNotifications } from '../notifications';
import {
  getEntityScmProvider,
  isSavedEEDefinition,
  getScmRepoUrlForAuth,
  messageFromUnknownError,
} from './helpers';
import {
  EE_BUILD_PENDING_MAX_AGE_MS,
  EE_BUILD_PENDING_SESSION_KEY,
  type EeBuildPendingPayload,
} from './eeBuildSession';

function buildScmCredentialOptions(
  url: string,
  provider: 'github' | 'gitlab' | null,
) {
  if (provider === 'gitlab') {
    return { url, additionalScope: { repoWrite: true } };
  }
  return { url };
}

function hasFreshPendingResume(expectedEntityRef?: string): boolean {
  try {
    const raw = sessionStorage.getItem(EE_BUILD_PENDING_SESSION_KEY);
    if (!raw) return false;
    const payload = JSON.parse(raw) as EeBuildPendingPayload;
    return (
      Boolean(payload.entityRef) &&
      (!expectedEntityRef || payload.entityRef === expectedEntityRef) &&
      typeof payload.savedAt === 'number' &&
      Date.now() - payload.savedAt <= EE_BUILD_PENDING_MAX_AGE_MS
    );
  } catch {
    return false;
  }
}

export type PendingResumeStatus = 'none' | 'pending' | 'succeeded' | 'failed';

export function useEEBuildFlow(expectedEntityRef?: string) {
  const { allowed, loading, error } = usePermission({
    permission: executionEnvironmentsBuildPermission,
  });
  const canBuild = allowed && !loading && !error;
  const scmAuthApi = useApi(scmAuthApiRef);
  const catalogApi = useApi(catalogApiRef);
  const { showNotification } = useNotifications();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [buildEntity, setBuildEntity] = useState<Entity | null>(null);
  /** SCM OAuth token for `POST /ansible/ee/build`. Cleared when the dialog closes. */
  const [scmToken, setScmToken] = useState<string | null>(null);
  const [scmProvider, setScmProvider] = useState<'github' | 'gitlab' | null>(
    null,
  );
  const [authBusy, setAuthBusy] = useState(false);
  const [pendingResumeStatus, setPendingResumeStatus] =
    useState<PendingResumeStatus>(() =>
      hasFreshPendingResume(expectedEntityRef) ? 'pending' : 'none',
    );
  const authInFlight = useRef(false);
  const generation = useRef(0);
  useEffect(
    () => () => {
      generation.current += 1;
    },
    [],
  );

  const failPendingResume = useCallback(() => {
    sessionStorage.removeItem(EE_BUILD_PENDING_SESSION_KEY);
    setPendingResumeStatus('failed');
  }, []);

  const closeDialog = useCallback(() => {
    setDialogOpen(false);
    setBuildEntity(null);
    setScmToken(null);
    setScmProvider(null);
  }, []);

  /** After full-page SCM OAuth, reopen the build dialog for the pending entity. */
  useEffect(() => {
    if (loading) return undefined;
    if (!canBuild) {
      if (pendingResumeStatus === 'pending') failPendingResume();
      sessionStorage.removeItem(EE_BUILD_PENDING_SESSION_KEY);
      closeDialog();
      return undefined;
    }
    const raw = sessionStorage.getItem(EE_BUILD_PENDING_SESSION_KEY);
    if (!raw) {
      return undefined;
    }

    let payload: EeBuildPendingPayload;
    try {
      payload = JSON.parse(raw) as EeBuildPendingPayload;
    } catch {
      sessionStorage.removeItem(EE_BUILD_PENDING_SESSION_KEY);
      if (pendingResumeStatus === 'pending') failPendingResume();
      return undefined;
    }

    if (
      !payload.entityRef ||
      (expectedEntityRef && payload.entityRef !== expectedEntityRef) ||
      typeof payload.savedAt !== 'number' ||
      Date.now() - payload.savedAt > EE_BUILD_PENDING_MAX_AGE_MS
    ) {
      sessionStorage.removeItem(EE_BUILD_PENDING_SESSION_KEY);
      if (pendingResumeStatus === 'pending') failPendingResume();
      return undefined;
    }

    let cancelled = false;
    catalogApi
      .getEntityByRef(payload.entityRef)
      .then(async resolved => {
        if (cancelled) {
          return;
        }
        if (
          !resolved ||
          !isSavedEEDefinition(resolved) ||
          stringifyEntityRef(resolved) !== payload.entityRef
        ) {
          failPendingResume();
          showNotification({
            title: 'Build',
            description:
              'Could not load the execution environment after sign-in. Open Build again from the catalog or details page.',
            severity: 'error',
          });
          return;
        }
        const repoUrl = getScmRepoUrlForAuth(resolved);
        if (!repoUrl) {
          failPendingResume();
          showNotification({
            title: 'Build',
            description:
              'This execution environment has no Git source metadata after sign-in. Open Build again from the catalog or details page.',
            severity: 'error',
          });
          return;
        }
        try {
          const provider = getEntityScmProvider(resolved);
          const creds = await scmAuthApi.getCredentials(
            buildScmCredentialOptions(repoUrl, provider),
          );
          if (cancelled) {
            return;
          }
          sessionStorage.removeItem(EE_BUILD_PENDING_SESSION_KEY);
          const tok = creds.token?.trim();
          if (!tok) {
            failPendingResume();
            showNotification({
              title: 'Build',
              description:
                'No Git token after sign-in. Open Build again to sign in to your Git host.',
              severity: 'error',
            });
            return;
          }
          setScmToken(tok);
          setScmProvider(provider);
          setBuildEntity(resolved);
          setDialogOpen(true);
          setPendingResumeStatus('succeeded');
        } catch (e: unknown) {
          if (!cancelled) {
            failPendingResume();
            showNotification({
              title: 'Sign-in failed',
              description: `Could not get Git credentials: ${messageFromUnknownError(
                e,
              )}`,
              severity: 'error',
            });
          }
        }
      })
      .catch(() => {
        if (!cancelled) {
          failPendingResume();
          showNotification({
            title: 'Build',
            description:
              'Could not load the execution environment after sign-in. Open Build again from the catalog or details page.',
            severity: 'error',
          });
        }
      });

    return () => {
      cancelled = true;
    };
  }, [
    catalogApi,
    scmAuthApi,
    showNotification,
    canBuild,
    loading,
    closeDialog,
    failPendingResume,
    pendingResumeStatus,
    expectedEntityRef,
  ]);

  const startBuildFlow = useCallback(
    async (entity: Entity) => {
      if (!canBuild || !isSavedEEDefinition(entity) || authInFlight.current) {
        return false;
      }
      const repoUrl = getScmRepoUrlForAuth(entity);
      if (!repoUrl) {
        showNotification({
          title: 'Cannot start build',
          description:
            'Add backstage.io/source-location and ansible.io/scm-provider (GitHub or GitLab) on this execution environment.',
          severity: 'error',
        });
        return false;
      }

      const entityRef = stringifyEntityRef({
        kind: entity.kind,
        namespace: entity.metadata.namespace ?? 'default',
        name: entity.metadata.name,
      });

      const started = generation.current;
      authInFlight.current = true;
      setAuthBusy(true);
      try {
        sessionStorage.setItem(
          EE_BUILD_PENDING_SESSION_KEY,
          JSON.stringify({
            entityRef,
            savedAt: Date.now(),
          } satisfies EeBuildPendingPayload),
        );
        const provider = getEntityScmProvider(entity);
        const creds = await scmAuthApi.getCredentials(
          buildScmCredentialOptions(repoUrl, provider),
        );
        if (started !== generation.current) return false;
        sessionStorage.removeItem(EE_BUILD_PENDING_SESSION_KEY);
        const tok = creds.token?.trim();
        if (!tok) {
          showNotification({
            title: 'Cannot start build',
            description:
              'No Git token was returned after sign-in. Check your Git host authentication in Backstage.',
            severity: 'error',
          });
          return false;
        }
        setScmToken(tok);
        setScmProvider(provider);
        setBuildEntity(entity);
        setDialogOpen(true);
        return true;
      } catch (e: unknown) {
        if (started !== generation.current) return false;
        sessionStorage.removeItem(EE_BUILD_PENDING_SESSION_KEY);
        showNotification({
          title: 'Sign-in failed',
          description: `Could not sign in to your Git host: ${messageFromUnknownError(
            e,
          )}`,
          severity: 'error',
        });
        return false;
      } finally {
        authInFlight.current = false;
        if (started === generation.current) setAuthBusy(false);
      }
    },
    [scmAuthApi, showNotification, canBuild],
  );

  return {
    startBuildFlow,
    canBuild,
    permissionLoading: loading,
    pendingResumeStatus,
    authBusy,
    dialogOpen: canBuild && dialogOpen,
    buildEntity,
    scmToken,
    scmProvider,
    closeDialog,
  };
}
