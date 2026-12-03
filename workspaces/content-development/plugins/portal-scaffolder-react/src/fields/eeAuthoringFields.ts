import type { FieldExtensionOptions } from '@backstage/plugin-scaffolder-react';
import { AdditionalBuildStepsPickerExtension } from '../components/AdditionalBuildStepsPicker/AdditionalBuildStepsPickerExtension';
import { BaseImagePickerExtension } from '../components/BaseImagePicker/BaseImagePickerExtension';
import { EEFileNamePickerExtension } from '../components/EEFileNamePicker/EEFileNamePickerExtension';
import { EETagsPickerExtension } from '../components/EETagsPicker/EETagsPickerExtension';
import { FileUploadPickerExtension } from '../components/FileUploadPicker/FileUploadPickerExtension';
import { MCPServersPickerExtension } from '../components/MCPServersPicker/MCPServersPickerExtension';
import { PackagesPickerExtension } from '../components/PackagesPicker/PackagesPickerExtension';
import {
  ScmSelectorExtension,
  type ScmSelectorData,
  type ScmSelectorOptions,
} from '../components/ScmSelector/ScmSelectorExtension';
import {
  validateEEFileName,
  validateEETags,
  validateScmSelector,
} from './eeFieldValidation';

const eeAuthoringFields = {
  AdditionalBuildStepsPicker: {
    component: AdditionalBuildStepsPickerExtension,
  },
  BaseImagePicker: {
    component: BaseImagePickerExtension,
  },
  EEFileNamePicker: {
    component: EEFileNamePickerExtension,
    validation: (value, validation) => {
      validateEEFileName(value).forEach(error => validation.addError(error));
    },
  },
  EETagsPicker: {
    component: EETagsPickerExtension,
    validation: (value, validation) => {
      validateEETags(value).forEach(error => validation.addError(error));
    },
  },
  FileUploadPicker: {
    component: FileUploadPickerExtension,
  },
  MCPServersPicker: {
    component: MCPServersPickerExtension,
  },
  PackagesPicker: {
    component: PackagesPickerExtension,
  },
  ScmSelector: {
    component: ScmSelectorExtension,
    validation: (value: ScmSelectorData | undefined, validation, context) => {
      const options = context.uiSchema?.['ui:options'] as
        | ScmSelectorOptions
        | undefined;
      validateScmSelector(
        value,
        Boolean(options?.requestUserCredentials),
      ).forEach(error => validation.addError(error));
    },
  },
} satisfies Record<string, Omit<FieldExtensionOptions<any, any>, 'name'>>;

export type EEAuthoringFieldName = keyof typeof eeAuthoringFields;

/** Get the widget options at Scaffolder's heterogeneous field boundary. */
export function getEEAuthoringField(
  fieldName: EEAuthoringFieldName,
): FieldExtensionOptions<any, any> {
  return {
    name: fieldName,
    ...eeAuthoringFields[fieldName],
  } as unknown as FieldExtensionOptions<any, any>;
}
