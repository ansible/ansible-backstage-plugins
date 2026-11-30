import { createFrontendFeatureLoader } from '@backstage/frontend-plugin-api';
import {
  createEvaluationAppModule,
  createEvaluationScaffolderModule,
  createEvaluationEntityModule,
  createEvaluationCatalogPlugin,
  evaluationOptions,
} from './hostFeatures';

/** Local-app opt-in. Dynamic discovery uses the typed module/plugin entry points. */
export default createFrontendFeatureLoader({
  loader: ({ config }) => {
    if (!config.getOptionalBoolean('portal.uiEvaluation.enabled')) return [];
    const { unified, early, query, compact } = evaluationOptions();
    if (!unified && !early && query.get('catalogProof') !== 'stock') return [];
    return [
      ...(query.get('catalogProof') === 'stock' || compact
        ? [createEvaluationCatalogPlugin()]
        : []),
      createEvaluationAppModule(),
      createEvaluationScaffolderModule(),
      createEvaluationEntityModule(),
    ];
  },
});
