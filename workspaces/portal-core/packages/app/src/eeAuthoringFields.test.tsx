import { useEffect, useState } from 'react';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { useLocation } from 'react-router-dom';
import { compatWrapper } from '@backstage/core-compat-api';
import { useApi } from '@backstage/core-plugin-api';
import {
  AppRootElementBlueprint,
  createFrontendPlugin,
  PageBlueprint,
} from '@backstage/frontend-plugin-api';
import { mockApis, renderTestApp } from '@backstage/frontend-test-utils';
import catalogPlugin from '@backstage/plugin-catalog/alpha';
import { catalogApiRef } from '@backstage/plugin-catalog-react';
import scaffolderPlugin from '@backstage/plugin-scaffolder/alpha';
import { scaffolderApiRef } from '@backstage/plugin-scaffolder-react';
import { formFieldsApiRef } from '@backstage/plugin-scaffolder-react/alpha';
import contentDevelopment from '@ansible/plugin-content-development/alpha';
import { createPortalContributionProvider } from '@ansible/portal-extension-host/alpha';
import { portalContributionsApiRef } from '@ansible/portal-extension-api/alpha';
import portalScaffolder from '@ansible/portal-scaffolder/alpha';
import portalScaffolderModule from '@ansible/portal-scaffolder-module';

const eeFieldNames = [
  'AdditionalBuildStepsPicker',
  'BaseImagePicker',
  'EEFileNamePicker',
  'EETagsPicker',
  'FileUploadPicker',
  'MCPServersPicker',
  'PackagesPicker',
  'ScmSelector',
];

function FieldProbe() {
  const formFields = useApi(formFieldsApiRef);
  const contributions = useApi(portalContributionsApiRef);
  const [loaded, setLoaded] = useState<string>();
  useEffect(() => {
    void formFields.loadFormFields().then(
      fields => {
        setLoaded(
          fields
            .flatMap(field =>
              field && typeof field === 'object' && 'name' in field
                ? [String(field.name)]
                : [],
            )
            .filter(name => eeFieldNames.includes(name))
            .sort()
            .join(','),
        );
      },
      (error: Error) => setLoaded(error.message),
    );
  }, [formFields]);
  const owned = (contributions.scaffolderFields ?? [])
    .filter(field => field.manifest.id === 'content-development')
    .map(field => field.fieldName)
    .sort();

  return (
    <>
      <p data-testid="native-fields">{loaded ?? 'Loading fields'}</p>
      <p data-testid="content-development-fields">{owned.join(',')}</p>
    </>
  );
}

function CurrentPath() {
  const { pathname } = useLocation();
  return (
    <span data-testid="current-path" hidden>
      {pathname}
    </span>
  );
}

const portalHost = createFrontendPlugin({
  pluginId: 'portal',
  extensions: [
    createPortalContributionProvider(),
    AppRootElementBlueprint.make({
      name: 'current-path',
      params: { element: <CurrentPath /> },
    }),
    PageBlueprint.make({
      params: {
        path: '/field-probe',
        loader: async () => compatWrapper(<FieldProbe />),
      },
    }),
  ],
});

it.each([false, true])(
  'loads Content Development EE fields exactly once with portal-scaffolder installed=%s',
  async withLegacyPlugin => {
    await renderTestApp({
      features: [
        portalHost,
        scaffolderPlugin,
        portalScaffolderModule,
        contentDevelopment,
        ...(withLegacyPlugin ? [portalScaffolder] : []),
      ],
      initialRouteEntries: ['/field-probe'],
      apis: [mockApis.permission()],
    });

    expect(
      await screen.findByTestId('content-development-fields'),
    ).toHaveTextContent(eeFieldNames.join(','));
    expect(
      await screen.findByText(eeFieldNames.join(','), {
        selector: '[data-testid="native-fields"]',
      }),
    ).toBeInTheDocument();
  },
);

it('submits an EE definition through native Scaffolder without portal-scaffolder', async () => {
  const baseImage = 'registry.example/ee-minimal:latest';
  const scaffold = jest.fn().mockResolvedValue({ taskId: 'ee-task' });
  await renderTestApp({
    features: [
      portalHost,
      catalogPlugin,
      scaffolderPlugin,
      portalScaffolderModule,
      contentDevelopment,
    ],
    initialRouteEntries: ['/create/templates/default/ee-definition'],
    apis: [
      mockApis.permission(),
      [
        catalogApiRef,
        { getEntityByRef: jest.fn().mockResolvedValue(undefined) },
      ],
      [
        scaffolderApiRef,
        {
          getTemplateParameterSchema: jest.fn().mockResolvedValue({
            title: 'Create an EE definition',
            steps: [
              {
                title: 'Definition',
                schema: {
                  type: 'object',
                  required: ['baseImage', 'eeFileName'],
                  properties: {
                    baseImage: {
                      type: 'string',
                      title: 'Base image',
                      default: baseImage,
                      enum: [baseImage, 'custom'],
                      enumNames: ['Standard EE', 'Custom image'],
                      'ui:field': 'BaseImagePicker',
                    },
                    eeFileName: {
                      type: 'string',
                      title: 'Definition name',
                      default: 'my-ee',
                      'ui:field': 'EEFileNamePicker',
                    },
                  },
                },
              },
            ],
          }),
          scaffold,
          getTask: () => new Promise<never>(() => {}),
        },
      ],
    ],
  });

  expect(await screen.findAllByRole('radio')).toHaveLength(2);
  fireEvent.click(await screen.findByRole('button', { name: 'Review' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Create' }));
  await waitFor(() =>
    expect(scaffold).toHaveBeenCalledWith(
      expect.objectContaining({
        templateRef: 'template:default/ee-definition',
        values: { baseImage, eeFileName: 'my-ee' },
      }),
    ),
  );
  await waitFor(() =>
    expect(screen.getByTestId('current-path')).toHaveTextContent(
      '/create/tasks/ee-task',
    ),
  );
});
