import { scaffolderPlugin } from '@backstage/plugin-scaffolder';
import { createScaffolderFieldExtension } from '@backstage/plugin-scaffolder-react';

import { BaseImagePickerExtension } from '@ansible/portal-scaffolder-react';

export const BaseImagePickerFieldExtension = scaffolderPlugin.provide(
  createScaffolderFieldExtension({
    name: 'BaseImagePicker',
    component: BaseImagePickerExtension,
  }),
);
