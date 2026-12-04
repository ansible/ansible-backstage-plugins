import { createDevApp } from '@backstage/dev-utils';
import { AapAuthApi } from '@ansible/aap-app-auth';
import { scmAuthApiRef } from '@backstage/integration-react';
import { catalogPlugin } from '@backstage/plugin-catalog';
import { catalogImportPlugin } from '@backstage/plugin-catalog-import';
import { rhAapAuthApiRef } from '@ansible/portal-extension-api';
import { AAPApis } from './apis';
import { SelfServicePage, selfServicePlugin } from './plugin';

jest.mock('@backstage/dev-utils', () => ({ createDevApp: jest.fn() }));

it('wires AAP authentication and Catalog Import in the standalone development app', async () => {
  const builder = {
    registerApi: jest.fn().mockReturnThis(),
    registerPlugin: jest.fn().mockReturnThis(),
    addPage: jest.fn().mockReturnThis(),
    render: jest.fn(),
  };
  jest
    .mocked(createDevApp)
    .mockReturnValue(builder as unknown as ReturnType<typeof createDevApp>);

  await import('../dev');

  expect(builder.registerApi).toHaveBeenCalledWith(AapAuthApi);
  expect(builder.registerApi).toHaveBeenCalledWith(
    expect.objectContaining({ api: scmAuthApiRef }),
  );
  expect(AapAuthApi.api).toBe(rhAapAuthApiRef);
  expect(AAPApis.deps.rhaapAuthApi).toBe(rhAapAuthApiRef);
  expect(builder.registerPlugin).toHaveBeenCalledWith(selfServicePlugin);
  expect(builder.registerPlugin).toHaveBeenCalledWith(catalogPlugin);
  expect(builder.registerPlugin).toHaveBeenCalledWith(catalogImportPlugin);
  expect(builder.addPage).toHaveBeenCalledWith(
    expect.objectContaining({ path: '/catalog/:namespace/:kind/:name' }),
  );
  expect(builder.addPage).toHaveBeenNthCalledWith(1, {
    element: <SelfServicePage />,
    title: 'Root Page',
    path: '/self-service',
  });
  expect(builder.render).toHaveBeenCalledTimes(1);
});
