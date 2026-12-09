import { legacyScaffolderRedirectDataRef } from '@ansible/portal-extension-api/alpha';
import { createExtensionTester } from '@backstage/frontend-test-utils';
import { legacyControllerHandoff } from './legacyControllerHandoff';

const { wizard } = createExtensionTester(legacyControllerHandoff).get(
  legacyScaffolderRedirectDataRef,
);

it('replaces stale prefill and forwards only the supported Controller fields', () => {
  const result = wizard?.({
    search: '?keep=value&formData=stale',
    state: {
      initialFormData: { name: 'example', image: 'image:latest', extra: true },
      controllerRepository: {
        registry: 'hub',
        repository: 'team/image',
        extra: true,
      },
      extra: true,
    },
  });

  expect(
    result && Object.fromEntries(new URLSearchParams(result.search)),
  ).toEqual({
    keep: 'value',
    formData: JSON.stringify({ name: 'example', image: 'image:latest' }),
  });
  expect(result?.state).toEqual({
    controllerRepository: { registry: 'hub', repository: 'team/image' },
  });
});

it.each([undefined, { registry: 'hub' }, { repository: 'team/image' }])(
  'keeps valid prefill when repository metadata is incomplete (%j)',
  repository => {
    expect(
      wizard?.({
        search: '',
        state: {
          initialFormData: { name: 'example', image: 'image:latest' },
          controllerRepository: repository,
        },
      }),
    ).toEqual({
      search: new URLSearchParams({
        formData: JSON.stringify({ name: 'example', image: 'image:latest' }),
      }).toString(),
      state: undefined,
    });
  },
);

it.each([null, {}, { initialFormData: { name: 'example' } }])(
  'declines a handoff without a valid name and image (%j)',
  state => {
    expect(wizard).toEqual(expect.any(Function));
    expect(wizard?.({ search: '', state })).toBeUndefined();
  },
);
