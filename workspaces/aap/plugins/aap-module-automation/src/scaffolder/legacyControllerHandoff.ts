import { LegacyScaffolderRedirectBlueprint } from '@ansible/portal-extension-api/alpha';

export const legacyControllerHandoff = LegacyScaffolderRedirectBlueprint.make({
  name: 'controller-handoff',
  params: {
    wizard({ search, state }) {
      const handoff = state as {
        initialFormData?: { name?: unknown; image?: unknown };
        controllerRepository?: { registry?: unknown; repository?: unknown };
      } | null;
      const { name, image } = handoff?.initialFormData ?? {};
      if (typeof name !== 'string' || typeof image !== 'string')
        return undefined;

      const query = new URLSearchParams(search);
      query.set('formData', JSON.stringify({ name, image }));
      const { registry, repository } = handoff?.controllerRepository ?? {};
      return {
        search: query.toString(),
        state:
          typeof registry === 'string' && typeof repository === 'string'
            ? { controllerRepository: { registry, repository } }
            : undefined,
      };
    },
  },
});
