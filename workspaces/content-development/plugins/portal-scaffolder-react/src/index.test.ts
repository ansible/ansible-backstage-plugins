import * as scaffolderReact from './index';

describe('public exports', () => {
  it.each([
    'FileUploadPickerExtension',
    'BaseImagePickerExtension',
    'getEEAuthoringField',
    'FieldValidationProvider',
    'useFieldValidation',
    'EEFileNamePickerExtension',
    'EETagsPickerExtension',
    'ScmSelectorExtension',
    'AdditionalBuildStepsPickerExtension',
    'PackagesPickerExtension',
    'MCPServersPickerExtension',
    'parseMarkdownLinks',
  ])('exports %s for consuming hosts', name => {
    expect(scaffolderReact).toHaveProperty(name, expect.any(Function));
  });
});

it.each([
  ['EEFileNamePicker', '   ', 'Name is required'],
  ['EETagsPicker', ['   '], 'Tag 1: Tag is required'],
  [
    'ScmSelector',
    { provider: 'github' },
    'Select a namespace after authenticating.',
  ],
] as const)(
  'registers the native validator for %s',
  async (name, value, error) => {
    const field = scaffolderReact.getEEAuthoringField(name);
    const addError = jest.fn();
    expect(field.name).toBe(name);
    expect(field.validation).toBeDefined();
    await field.validation?.(
      value,
      { addError },
      {
        apiHolder: { get: () => undefined },
        formData: {},
        schema: {},
        uiSchema: {
          'ui:options': { requestUserCredentials: { secretsKey: 'SCM_TOKEN' } },
        },
      },
    );
    expect(addError).toHaveBeenCalledWith(error);
  },
);
