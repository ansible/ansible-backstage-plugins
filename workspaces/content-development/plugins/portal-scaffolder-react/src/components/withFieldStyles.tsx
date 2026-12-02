import type { ComponentType } from 'react';
import {
  createGenerateClassName,
  StylesProvider,
} from '@material-ui/core/styles';

// Dynamic plugins can load another copy of MUI after a field mounts. Keep our
// component selectors and sheet manager separate from the host and other plugins.
// Do not inherit an SSR sheet cache: cached detached sheets are not reattached on reopen.
const generateClassName = createGenerateClassName({ seed: 'portal-ee-fields' });
const sheetsManager = new Map();

export function withFieldStyles<Props extends object>(
  Field: ComponentType<Props>,
) {
  function StyledField(props: Props) {
    return (
      <StylesProvider
        generateClassName={generateClassName}
        sheetsManager={sheetsManager}
        sheetsCache={undefined}
      >
        <Field {...props} />
      </StylesProvider>
    );
  }
  StyledField.displayName = `WithFieldStyles(${
    Field.displayName || Field.name
  })`;
  return StyledField;
}
