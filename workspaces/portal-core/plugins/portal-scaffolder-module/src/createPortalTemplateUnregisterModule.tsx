import {
  createFrontendModule,
  dialogApiRef,
  useApi,
  type DialogApi,
} from '@backstage/frontend-plugin-api';
import type catalogPlugin from '@backstage/plugin-catalog/alpha';
import {
  UnregisterEntityDialog,
  useEntity,
} from '@backstage/plugin-catalog-react';
import { EntityContextMenuItemBlueprint } from '@backstage/plugin-catalog-react/alpha';
import { useEffect, useRef, type ComponentProps } from 'react';
import {
  useLocation,
  useNavigate,
  type NavigateFunction,
} from 'react-router-dom';
import { useTemplatesPath } from './useTemplatesPath';

const unregisterExtensionId =
  'entity-context-menu-item:catalog/unregister-entity';

function UnregisterDialog(
  props: Readonly<ComponentProps<typeof UnregisterEntityDialog>>,
) {
  const { pathname } = useLocation();
  const initialPathname = useRef(pathname);
  const { onClose } = props;

  useEffect(() => {
    if (pathname !== initialPathname.current) onClose();
  }, [pathname, onClose]);

  return <UnregisterEntityDialog {...props} />;
}

function openTemplateUnregisterDialog(
  dialogApi: DialogApi,
  entity: ComponentProps<typeof UnregisterEntityDialog>['entity'],
  navigate: NavigateFunction,
  templatesPath: string,
) {
  dialogApi.open(({ dialog }) => (
    <UnregisterDialog
      open
      entity={entity}
      onClose={() => dialog.close()}
      onConfirm={() => {
        dialog.close();
        navigate(templatesPath, { replace: true });
      }}
    />
  ));
}

/** Return to Templates after unregistering a Template from native Catalog. */
export function createPortalTemplateUnregisterModule(
  catalog: Pick<typeof catalogPlugin, 'getExtension'>,
) {
  const unregister = catalog.getExtension(unregisterExtensionId);

  return createFrontendModule({
    pluginId: 'catalog',
    extensions: [
      unregister.override({
        factory(originalFactory) {
          const { useProps: useNativeUnregisterProps } = originalFactory().get(
            EntityContextMenuItemBlueprint.dataRefs.data,
          );

          return originalFactory({
            params: {
              useProps: function useUnregisterProps() {
                const nativeProps = useNativeUnregisterProps();
                const { entity } = useEntity();
                const templatesPath = useTemplatesPath();
                const dialogApi = useApi(dialogApiRef);
                const navigate = useNavigate();

                if (
                  entity.kind.toLowerCase() !== 'template' ||
                  !templatesPath
                ) {
                  return nativeProps;
                }

                return {
                  ...nativeProps,
                  onClick: () => {
                    if (nativeProps.disabled) return;
                    openTemplateUnregisterDialog(
                      dialogApi,
                      entity,
                      navigate,
                      templatesPath,
                    );
                  },
                };
              },
            },
          });
        },
      }),
    ],
  });
}
