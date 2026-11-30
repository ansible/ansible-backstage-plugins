import type { FrontendPlugin } from '@backstage/frontend-plugin-api';
import { createEvaluationCatalogPlugin } from './hostFeatures';

const evaluationCatalog: FrontendPlugin = createEvaluationCatalogPlugin();
export default evaluationCatalog;
