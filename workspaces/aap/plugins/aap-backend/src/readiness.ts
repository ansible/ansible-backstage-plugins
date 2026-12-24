import {
  coreServices,
  createBackendPlugin,
} from '@backstage/backend-plugin-api';
import type { Config } from '@backstage/config';
import { ansibleServiceRef, type IAAPService } from '@ansible/aap-node';
import {
  portalReadinessServiceRef,
  type PortalReadinessCheck,
} from '@ansible/portal-plugin-node';

/** AAP owns the probe; the host decides whether its result gates traffic. */
export function createAapReadinessCheck(
  config: Config,
  service: Pick<IAAPService, 'executeGetRequest'>,
): PortalReadinessCheck {
  return {
    id: 'aap',
    async check(signal) {
      signal.throwIfAborted();
      const baseUrl = config.getOptionalString('ansible.rhaap.baseUrl');
      const token = config.getOptionalString('ansible.rhaap.token');
      if (!baseUrl || !token?.trim())
        throw new Error('AAP readiness configuration missing');
      const url = new URL(baseUrl);
      if (
        !['http:', 'https:'].includes(url.protocol) ||
        url.username ||
        url.password
      ) {
        throw new Error('Invalid AAP gateway URL');
      }
      const response = await service.executeGetRequest(
        'api/gateway/v1/me/',
        token,
        undefined,
        { signal, redirect: 'error' },
      );
      const data: unknown = await response.json();
      signal.throwIfAborted();
      if (
        !data ||
        typeof data !== 'object' ||
        !('results' in data) ||
        !Array.isArray(data.results) ||
        data.results.length !== 1 ||
        !Number.isSafeInteger(data.results[0]?.id) ||
        data.results[0].id <= 0 ||
        typeof data.results[0]?.username !== 'string' ||
        !data.results[0].username
      ) {
        throw new Error('Invalid AAP gateway identity response');
      }
    },
  };
}

/** Independent of catalog and Controller template-access feature flags. */
export const aapReadinessPlugin = createBackendPlugin({
  pluginId: 'aap-readiness',
  register(reg) {
    reg.registerInit({
      deps: {
        config: coreServices.rootConfig,
        service: ansibleServiceRef,
        readiness: portalReadinessServiceRef,
        lifecycle: coreServices.lifecycle,
      },
      init({ config, service, readiness, lifecycle }) {
        return Promise.resolve().then(() => {
          const unregister = readiness.register(
            createAapReadinessCheck(config, service),
          );
          lifecycle.addShutdownHook(unregister);
        });
      },
    });
  },
});
