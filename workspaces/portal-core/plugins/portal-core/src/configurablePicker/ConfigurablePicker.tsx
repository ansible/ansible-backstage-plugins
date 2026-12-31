import { useEffect, useRef, useState } from 'react';
import { Grid, Typography } from '@material-ui/core';
import { SharedPicker, type PickerOption } from './SharedPicker';
import { usePickerRequests } from './usePickerRequests';

export type Choice = PickerOption & { data?: unknown; aliases?: string[] };
export type Selection = Record<string, Choice | null>;
export type FieldDefinition = {
  id: string;
  label: string;
  dependsOn?: string[];
  required?: boolean;
  customValue?: boolean;
  selectOnlyOption?: boolean;
  load(selection: Selection): Promise<Choice[]>;
};
export type PickerDefinition<T> = {
  fields: FieldDefinition[];
  mode: 'single' | 'multiple';
  title: string;
  restore(record: T): Selection;
  build(selection: Selection): T | undefined;
};

export function ChoiceField({
  field,
  selection,
  onChange,
  disabled,
  multiple,
}: {
  multiple?: { saved: Choice[]; onChange(choices: Choice[]): void };
  field: FieldDefinition;
  selection: Selection;
  onChange(choice: Choice | null): void;
  disabled?: boolean;
}) {
  const [options, setOptions] = useState<Choice[]>([]);
  const [retry, setRetry] = useState(0);
  const { loading, errors, reset, run } = usePickerRequests<'choices'>();
  const latest = useRef({ field, selection, onChange, disabled });
  latest.current = { field, selection, onChange, disabled };
  const dependencies = field.dependsOn ?? [];
  const ready = dependencies.every(key => Boolean(selection[key]?.id));
  const dependencyKey = JSON.stringify(
    dependencies.map(key => selection[key]?.id ?? null),
  );
  useEffect(() => {
    setOptions([]);
    if (!ready) {
      reset('choices');
      return undefined;
    }
    void run(
      'choices',
      () => latest.current.field.load(latest.current.selection),
      choices => {
        setOptions(choices);
        const current = latest.current;
        if (
          current.field.selectOnlyOption &&
          !current.disabled &&
          !current.selection[current.field.id] &&
          choices.length === 1
        ) {
          current.onChange(choices[0]);
        }
      },
      () => {
        setOptions([]);
        return `Unable to load ${field.label.toLowerCase()}. Check your sign-in and access, then retry.`;
      },
    );
    return () => reset('choices');
  }, [dependencyKey, ready, retry, field.id, field.label, run, reset]);
  const selected = selection[field.id];
  // Preserve saved options across retry, even when they are absent from the latest list.
  const resolved = selected
    ? (options.find(option => option.id === selected.id) ??
      options.find(option => option.aliases?.includes(selected.id)) ??
      selected)
    : null;
  const savedChoices = multiple?.saved ?? (resolved ? [resolved] : []);
  const visible = [
    ...options,
    ...savedChoices.filter(
      saved => !options.some(option => option.id === saved.id),
    ),
  ];
  return (
    <SharedPicker
      label={field.label}
      options={visible}
      value={resolved?.id ?? null}
      multiple={
        multiple && {
          ids: multiple.saved.map(choice => choice.id),
          onCommit: ids =>
            multiple.onChange(
              ids.flatMap(id => visible.find(choice => choice.id === id) ?? []),
            ),
        }
      }
      onCommit={key =>
        onChange(
          key === null
            ? null
            : (visible.find(item => item.id === key) ?? {
                id: key,
                label: key,
              }),
        )
      }
      disabled={disabled || !ready}
      required={field.required}
      customValue={field.customValue}
      loading={!!loading.choices}
      error={errors.choices}
      onRetry={() => setRetry(value => value + 1)}
    />
  );
}

export function updateSelection(
  fields: FieldDefinition[],
  selection: Selection,
  field: FieldDefinition,
  choice: Choice | null,
): Selection {
  const next = { ...selection, [field.id]: choice };
  const changed = new Set([field.id]);
  // Definitions are ordered: dependencies must precede their children.
  for (const item of fields) {
    if (item.dependsOn?.some(key => changed.has(key))) {
      next[item.id] = null;
      changed.add(item.id);
    }
  }
  return next;
}

/** A configured field sequence with optional record aggregation, not a new page. */
export function ConfigurablePicker<T>({
  definition,
  value,
  onChange,
  disabled,
  errors = [],
}: {
  definition: PickerDefinition<T>;
  value: T[];
  onChange(value: T[]): void;
  disabled?: boolean;
  errors?: string[];
}) {
  const [selection, setSelection] = useState<Selection>(() =>
    definition.mode === 'single' && value[0]
      ? definition.restore(value[0])
      : {},
  );
  const single = definition.mode === 'single';
  const saved = single && value[0] ? JSON.stringify(value[0]) : '';
  const restore = useRef(definition.restore);
  restore.current = definition.restore;
  useEffect(() => {
    if (single) setSelection(saved ? restore.current(JSON.parse(saved)) : {});
  }, [single, saved]);
  const commit = (field: FieldDefinition, choice: Choice | null) => {
    if (disabled) return;
    const next = updateSelection(definition.fields, selection, field, choice);
    setSelection(next);
    if (single) {
      const record = definition.build(next);
      onChange(record === undefined ? [] : [record]);
    }
  };
  return (
    <Grid container direction="column" spacing={2}>
      <Grid item>
        <Typography component="h3" variant="h6">
          {definition.title}
        </Typography>
      </Grid>
      {definition.fields.map(field => (
        <Grid item key={field.id}>
          <ChoiceField
            field={field}
            multiple={
              definition.mode === 'multiple'
                ? {
                    saved: value.flatMap(
                      row => definition.restore(row)[field.id] ?? [],
                    ),
                    onChange: choices =>
                      onChange(
                        choices.flatMap(choice => {
                          const row = definition.build({ [field.id]: choice });
                          return row === undefined ? [] : [row];
                        }),
                      ),
                  }
                : undefined
            }
            selection={selection}
            onChange={choice => commit(field, choice)}
            disabled={disabled}
          />
        </Grid>
      ))}
      {errors.length > 0 && (
        <Grid item>
          <Typography color="error">{errors.join(', ')}</Typography>
        </Grid>
      )}
    </Grid>
  );
}
