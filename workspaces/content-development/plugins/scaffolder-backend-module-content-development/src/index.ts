import { createBackendFeatureLoader } from '@backstage/backend-plugin-api';
import { eeEntityLifecycleServiceFactory } from './eeEntityLifecycleAdapter';
import { scaffolderModuleContentDevelopment } from './module';
import { catalogModuleEeBuild } from './ee-build/module';

export * from './actions';
export { scaffolderModuleContentDevelopment } from './module';

export default createBackendFeatureLoader({
  loader: function* loader() {
    yield eeEntityLifecycleServiceFactory;
    yield scaffolderModuleContentDevelopment;
    yield catalogModuleEeBuild;
  },
});
