import { createContext, useContext, type ReactNode } from 'react';
import { type Entity } from '@backstage/catalog-model';
import {
  coreExtensionData,
  ExtensionBoundary,
  type ExtensionDefinition,
  type AppNode,
} from '@backstage/frontend-plugin-api';
import catalogPlugin from '@backstage/plugin-catalog/alpha';
import {
  EntityContextMenuItemBlueprint,
  type EntityContextMenuItemData,
} from '@backstage/plugin-catalog-react/alpha';
import { useEntity } from '@backstage/plugin-catalog-react';
import { alertApiRef, useApi } from '@backstage/core-plugin-api';
import { MenuItem } from '@backstage/ui';

export type StockAction = {
  id: string;
  node: AppNode;
  data: EntityContextMenuItemData;
  filter: (entity: Entity) => boolean;
};

const StockActionsContext = createContext<readonly StockAction[]>([]);

export function StockActionsProvider({
  actions,
  children,
}: {
  actions: readonly StockAction[];
  children: ReactNode;
}) {
  return (
    <StockActionsContext.Provider value={actions}>
      {children}
    </StockActionsContext.Provider>
  );
}

/** Call each original useProps inside the entity and extension contexts. */
function StockActionItem({ action }: { action: StockAction }) {
  const { title, disabled, onClick, ...props } = action.data.useProps();
  const alerts = useApi(alertApiRef);
  const onAction = onClick
    ? () => {
        void Promise.resolve()
          .then(onClick)
          .catch(error =>
            alerts.post({
              message:
                error instanceof Error ? error.message : 'Entity action failed',
              severity: 'error',
            }),
          );
      }
    : undefined;
  return (
    <MenuItem
      id={action.id}
      iconStart={action.data.icon}
      isDisabled={disabled}
      onAction={onAction}
      {...('href' in props ? { href: props.href } : {})}
    >
      {title}
    </MenuItem>
  );
}

export function StockEntityActionItems() {
  const actions = useContext(StockActionsContext);
  const { entity } = useEntity();
  return (
    <>
      {actions
        .filter(action => action.filter(entity))
        .map(action => (
          <ExtensionBoundary key={action.id} node={action.node}>
            <StockActionItem action={action} />
          </ExtensionBoundary>
        ))}
    </>
  );
}

/** Preserve the original route, loader, tabs, dialogs, and all output data. */
export const stockEntityActionsBridge: ExtensionDefinition = catalogPlugin
  .getExtension('page:catalog/entity')
  .override({
    *factory(originalFactory, { inputs }) {
      const original = originalFactory();
      const actions = inputs.contextMenuItems.map(item => ({
        id: item.node.spec.id,
        node: item.node,
        data: item.get(EntityContextMenuItemBlueprint.dataRefs.data),
        filter:
          item.get(EntityContextMenuItemBlueprint.dataRefs.filterFunction) ??
          (() => true),
      }));
      yield* original;
      yield coreExtensionData.reactElement(
        <StockActionsProvider actions={actions}>
          {original.get(coreExtensionData.reactElement)}
        </StockActionsProvider>,
      );
    },
  });

/** Same optional repository action for either header; stock menu hosts it. */
export const viewRepositorySourceAction: ExtensionDefinition =
  EntityContextMenuItemBlueprint.make({
    name: 'header-proof-source',
    params: {
      icon: <span aria-hidden>↗</span>,
      filter: entity =>
        entity.spec?.type === 'git-repository' &&
        /^url:https?:\/\//.test(
          entity.metadata.annotations?.['backstage.io/source-location'] ?? '',
        ),
      useProps: () => {
        const { entity } = useEntity();
        return {
          title: 'Open repository source',
          href: entity.metadata.annotations![
            'backstage.io/source-location'
          ].replace(/^url:/, ''),
        };
      },
    },
  });
