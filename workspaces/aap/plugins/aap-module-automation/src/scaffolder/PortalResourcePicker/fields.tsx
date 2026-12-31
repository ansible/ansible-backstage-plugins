import { useMemo } from 'react';
import { FormHelperText } from '@material-ui/core';
import { useApi, identityApiRef } from '@backstage/core-plugin-api';
import {
  scaffolderApiRef,
  type FieldExtensionComponentProps,
} from '@backstage/plugin-scaffolder-react';
import { rhAapAuthApiRef } from '@ansible/portal-extension-api';
import {
  ConfigurablePicker,
  type PickerDefinition,
} from '@ansible/portal-core/configurable-picker';
import {
  aapUrlDefinition,
  collectionsDefinition,
  credentialsDefinition,
  type Credential,
  inventoryDefinition,
  instanceGroupsDefinition,
  labelsDefinition,
  organizationDefinition,
  scmCredentialDefinition,
  executionEnvironmentDefinition,
  type Inventory,
  type Lookup,
} from './definitions';
import { CollectionCards } from './CollectionCards';
import type { CollectionItem } from './types';

function useLookup(provider: 'portal-catalog' | 'aap-api'): Lookup {
  const auth = useApi(rhAapAuthApiRef);
  const identity = useApi(identityApiRef);
  const scaffolder = useApi(scaffolderApiRef);
  return useMemo(
    () =>
      async (resource, context = {}) => {
        const token = await auth.getAccessToken();
        let lookupContext = context;
        if (provider === 'portal-catalog') {
          const credentials = await identity.getCredentials();
          if (!credentials.token) throw Error('Backstage identity required');
          lookupContext = {
            ...context,
            backstageIdentityToken: credentials.token,
          };
        }
        if (!scaffolder.autocomplete) throw Error('Autocomplete unavailable');
        const { results } = await scaffolder.autocomplete({
          token,
          provider,
          resource,
          context: lookupContext,
        });
        if (!Array.isArray(results))
          throw Error('Invalid autocomplete response');
        return results;
      },
    [auth, identity, scaffolder, provider],
  );
}
type PickerProps<T> = Pick<
  FieldExtensionComponentProps<T>,
  'formData' | 'disabled' | 'readonly' | 'rawErrors'
> & { onChange(value: T | undefined): void };

export function ConfigurableCollections(props: PickerProps<CollectionItem[]>) {
  const lookup = useLookup('portal-catalog');
  const definition = useMemo(() => collectionsDefinition(lookup), [lookup]);
  return (
    <CollectionCards
      definition={definition}
      value={props.formData ?? []}
      onChange={props.onChange}
      disabled={props.disabled || props.readonly}
      errors={props.rawErrors}
    />
  );
}
function SingleAapResource({
  props,
  definition,
}: {
  props: PickerProps<Inventory>;
  definition: PickerDefinition<Inventory>;
}) {
  const record = props.formData;
  // Generated forms can pass an empty object before a resource is selected.
  const hasSelection =
    record &&
    (typeof record.id === 'string' || typeof record.id === 'number') &&
    typeof record.name === 'string';
  return (
    <ConfigurablePicker
      definition={definition}
      value={hasSelection ? [record] : []}
      onChange={rows => props.onChange(rows[0])}
      disabled={props.disabled || props.readonly}
      errors={props.rawErrors}
    />
  );
}

function ConfigurableAapRecord(
  props: PickerProps<Inventory> & {
    define: (lookup: Lookup) => PickerDefinition<Inventory>;
  },
) {
  const lookup = useLookup('aap-api');
  const { define } = props;
  const definition = useMemo(() => define(lookup), [define, lookup]);
  return <SingleAapResource props={props} definition={definition} />;
}

function ConfigurableExecutionEnvironment(
  props: PickerProps<Inventory> & { organizationId?: number },
) {
  const lookup = useLookup('aap-api');
  const { organizationId } = props;
  const definition = useMemo(
    () => executionEnvironmentDefinition(lookup, organizationId),
    [lookup, organizationId],
  );
  return (
    <>
      <SingleAapResource
        key={organizationId ?? 'no-organization'}
        props={props}
        definition={definition}
      />
      {organizationId === undefined && (
        <FormHelperText>
          Organization is required to load execution environments.
        </FormHelperText>
      )}
    </>
  );
}

function MultiAapResource<T extends Inventory>({
  props,
  definition,
}: {
  props: PickerProps<T[]>;
  definition: PickerDefinition<T>;
}) {
  return (
    <ConfigurablePicker
      definition={definition}
      value={(props.formData ?? []).filter(
        row =>
          row &&
          (typeof row.id === 'string' || typeof row.id === 'number') &&
          typeof row.name === 'string',
      )}
      onChange={props.onChange}
      disabled={props.disabled || props.readonly}
      errors={props.rawErrors}
    />
  );
}

export function ConfigurableCredentials(props: PickerProps<Credential[]>) {
  const lookup = useLookup('aap-api');
  const definition = useMemo(() => credentialsDefinition(lookup), [lookup]);
  return <MultiAapResource props={props} definition={definition} />;
}

function ConfigurableAapOverride(
  props: PickerProps<Inventory[]> & {
    description?: string;
    define: (lookup: Lookup) => PickerDefinition<Inventory>;
  },
) {
  const lookup = useLookup('aap-api');
  const { define } = props;
  const definition = useMemo(() => define(lookup), [define, lookup]);
  return (
    <>
      {props.description && (
        <FormHelperText>{props.description}</FormHelperText>
      )}
      <MultiAapResource props={props} definition={definition} />
    </>
  );
}

export function PortalResourcePicker(
  props: FieldExtensionComponentProps<
    CollectionItem[] | Credential[] | Inventory[] | Inventory | undefined
  >,
) {
  const options = props.uiSchema?.['ui:options'];
  const variant = options?.variant;
  const value = props.formData;
  if (
    variant === 'collections' &&
    (value === undefined || Array.isArray(value))
  ) {
    return (
      <ConfigurableCollections
        {...props}
        formData={value as CollectionItem[] | undefined}
        onChange={props.onChange}
      />
    );
  }
  if (
    variant === 'aap-credentials' &&
    (value === undefined || Array.isArray(value))
  ) {
    return (
      <ConfigurableCredentials
        {...props}
        formData={value as Credential[] | undefined}
        onChange={props.onChange}
      />
    );
  }
  if (
    (variant === 'aap-instance-groups' || variant === 'aap-labels') &&
    (value === undefined || Array.isArray(value))
  ) {
    return (
      <ConfigurableAapOverride
        {...props}
        define={
          variant === 'aap-labels' ? labelsDefinition : instanceGroupsDefinition
        }
        description={props.schema.description}
        formData={value as Inventory[] | undefined}
        onChange={props.onChange}
      />
    );
  }
  if (variant === 'aap-execution-environment' && !Array.isArray(value)) {
    const id = options?.organizationId;
    const organizationId =
      typeof id === 'number' && Number.isSafeInteger(id) && id > 0
        ? id
        : undefined;
    return (
      <ConfigurableExecutionEnvironment
        {...props}
        organizationId={organizationId}
        formData={value}
        onChange={props.onChange}
      />
    );
  }
  const singleDefinitions = {
    'aap-inventory': inventoryDefinition,
    'aap-url': aapUrlDefinition,
    'aap-organization': organizationDefinition,
    'aap-scm-credential': scmCredentialDefinition,
  };
  if (
    (variant === 'aap-inventory' ||
      variant === 'aap-url' ||
      variant === 'aap-organization' ||
      variant === 'aap-scm-credential') &&
    !Array.isArray(value)
  ) {
    return (
      <ConfigurableAapRecord
        {...props}
        define={singleDefinitions[variant]}
        formData={value}
        onChange={props.onChange}
      />
    );
  }
  return (
    <FormHelperText error role="alert">
      Configure PortalResourcePicker with a supported variant and matching value
      shape.
    </FormHelperText>
  );
}
