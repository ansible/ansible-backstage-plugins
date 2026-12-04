import { createFrontendModule } from '@backstage/frontend-plugin-api';
import { controllerTemplateAccess } from './scaffolder/ControllerTemplateAccess';

export default createFrontendModule({
  pluginId: 'app',
  extensions: [controllerTemplateAccess],
});
