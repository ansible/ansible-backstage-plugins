import { scaffolderPlugin } from '@backstage/plugin-scaffolder';
import { createScaffolderFieldExtension } from '@backstage/plugin-scaffolder-react';
import { validatePortalResourcePicker } from './PortalResourcePicker/CollectionCards';
import { PortalResourcePicker } from './PortalResourcePicker/fields';

export const PortalResourcePickerExtension = scaffolderPlugin.provide(
  createScaffolderFieldExtension({
    name: 'PortalResourcePicker',
    component: PortalResourcePicker,
    validation: validatePortalResourcePicker,
  }),
);
