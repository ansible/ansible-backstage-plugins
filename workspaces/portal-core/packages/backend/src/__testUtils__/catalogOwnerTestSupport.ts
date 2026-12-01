import express from 'express';
import {
  createRouter as aapRouter,
  type AapRouterOptions,
} from '@ansible/backstage-plugin-catalog-backend-module-aap';
import {
  createRouter as contentRouter,
  getContentSyncStatus,
  type ContentRouterOptions,
} from '@ansible/backstage-plugin-catalog-backend-module-content';
import { PortalCatalogStatusSources } from '@ansible/portal-plugin-node';

export * from '@ansible/backstage-plugin-catalog-backend-module-content/catalogHelpers';
export {
  formatNameSpace,
  getEffectiveNamespace,
  validateNamespace,
} from '@ansible/backstage-plugin-catalog-backend-module-aap/catalogHelpers';
export {
  organizationParser,
  teamParser,
  userParser,
  aapJobTemplateParser,
} from '@ansible/backstage-plugin-catalog-backend-module-aap/catalogParsers';
export {
  scmCollectionParser,
  repositoryParser,
} from '@ansible/backstage-plugin-catalog-backend-module-content/catalogParsers';
export {
  AAPEntityProvider,
  AAPJobTemplateProvider,
} from '@ansible/backstage-plugin-catalog-backend-module-aap';
export type {
  ContentAnsibleGitContentsProvider,
  ContentPahCollectionProvider,
  AnsibleGitContentsSourceConfig,
  DiscoveredGalaxyFile,
} from '@ansible/backstage-plugin-catalog-backend-module-content';

/** Test composition uses the real owner routers and SDK read-only registry. */
export async function createRouter(
  options: Omit<AapRouterOptions, 'slice'> &
    Omit<ContentRouterOptions, 'slice'> & {
      slice: 'all' | 'aap' | 'content' | 'ee' | 'split';
    },
  contentFirst = false,
): Promise<express.Router> {
  const router = express.Router();
  const statusSources = new PortalCatalogStatusSources();
  statusSources.register({
    id: 'content.catalog-sync',
    source: {
      isReady: () => true,
      getStatus: () => getContentSyncStatus(options),
    },
  });
  const ownerRouters: express.Router[] = [];
  if (['all', 'aap', 'split'].includes(options.slice)) {
    ownerRouters.push(
      (await aapRouter({
        ...options,
        slice: options.slice === 'all' ? 'all' : 'aap',
        statusSources,
      })) as any,
    );
  }
  if (options.slice !== 'aap') {
    ownerRouters.push(
      (await contentRouter({
        ...options,
        slice: options.slice === 'ee' ? 'ee' : 'content',
        statusSources,
      })) as any,
    );
  }
  if (contentFirst) ownerRouters.reverse();
  ownerRouters.forEach(owner => router.use(owner));
  return router;
}

export {
  parseEeBuildRequestBody,
  resolveEntityAndRepo,
  EE_BUILD_CATALOG_CREDENTIALS_LOCALS_KEY,
  resolveGitlabRepoForEeBuild,
  parseGitLabRepoFromSourceUrl,
  assertSafeRepoRelativeEeDir,
  assertSafeEeFileName,
  resolveGithubRepoForEeBuild,
  parseGitHubRepoFromSourceUrl,
  handleEeBuildDispatch,
  validateGitLabHost,
  dispatchEeBuildGitlab,
  validateGitHubHost,
  dispatchEeBuild,
  getGitHubIntegrationForHost,
  isKnownEeBuildError,
  createRequireUserOrExternalAccessMiddleware,
  checkRequireUserOrExternalAccess,
} from '@ansible/backstage-rhaap-common/catalog';
export type {
  EeBuildRequestValidated,
  ResolvedEeEntity,
  EeGitlabDispatchContext,
  ParsedGitLabRepoFromSource,
  EeGithubDispatchContext,
  ParsedGitHubRepoFromSource,
  HandleEeBuildDispatchOptions,
  DispatchEeBuildGitlabOptions,
  DispatchEeBuildOptions,
  RequireUserOrExternalAccessDeps,
} from '@ansible/backstage-rhaap-common/catalog';
