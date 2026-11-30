import {
  createFrontendModule,
  type FrontendPlugin,
} from '@backstage/frontend-plugin-api';
import catalogPlugin from '@backstage/plugin-catalog/alpha';
import { stockCatalogProofPage } from './StockCatalogProof';
import {
  stockEntityActionsBridge,
  viewRepositorySourceAction,
} from './StockEntityActionsBridge';
import {
  unifiedPageHeader,
  unifiedRepositoryEntityHeader,
} from './UnifiedHeaderProof';
import { screenshotTemplatesSubPage } from './ScreenshotTemplatesList';
import {
  headerComparisonExtension,
  addTemplateHeaderAction,
  syncTemplateHeaderAction,
} from './HeaderComparison';

export function evaluationOptions() {
  const query = new URLSearchParams(window.location.search);
  const mode = query.get('headerProof');
  return {
    query,
    mode,
    compact: mode === 'unified-bui',
    unified: mode === 'unified-bui' || mode === 'unified-hybrid',
    early: mode === 'blueprint' || mode === 'screenshot' || mode === 'lowcost',
  };
}
export function createEvaluationAppModule() {
  const { unified, early } = evaluationOptions();
  return createFrontendModule({
    pluginId: 'app',
    extensions:
      unified || early
        ? [unified ? unifiedPageHeader : headerComparisonExtension]
        : [],
  });
}
export function createEvaluationScaffolderModule() {
  const { unified, mode } = evaluationOptions();
  return createFrontendModule({
    pluginId: 'scaffolder',
    extensions: [
      ...(unified || mode === 'screenshot' ? [screenshotTemplatesSubPage] : []),
      ...(mode === 'blueprint' ? [addTemplateHeaderAction] : []),
      ...(mode === 'lowcost' ? [syncTemplateHeaderAction] : []),
    ],
  });
}
export function createEvaluationEntityModule() {
  const { unified, compact } = evaluationOptions();
  return createFrontendModule({
    pluginId: 'catalog',
    extensions: unified
      ? [
          ...(compact ? [unifiedRepositoryEntityHeader] : []),
          viewRepositorySourceAction,
        ]
      : [],
  });
}
export function createEvaluationCatalogPlugin(): FrontendPlugin {
  const { query, compact } = evaluationOptions();
  return catalogPlugin.withOverrides({
    extensions: [
      ...(query.get('catalogProof') === 'stock' ? [stockCatalogProofPage] : []),
      ...(compact ? [stockEntityActionsBridge] : []),
    ],
  });
}
