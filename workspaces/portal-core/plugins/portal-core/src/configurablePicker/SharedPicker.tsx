import { useEffect, useState, type Ref } from 'react';
import {
  Button,
  Grid,
  TextField,
  Typography,
  CircularProgress,
} from '@material-ui/core';
import Autocomplete from '@material-ui/lab/Autocomplete';

export type PickerOption = { id: string; label: string; description?: string };
export type SharedPickerProps = {
  label: string;
  options: PickerOption[];
  value: string | null;
  onCommit(value: string | null): void;
  multiple?: { ids: string[]; onCommit(ids: string[]): void };
  inputRef?: Ref<HTMLInputElement>;
  disabled?: boolean;
  loading?: boolean;
  required?: boolean;
  customValue?: boolean;
  error?: string;
  help?: string;
  onRetry?: () => void;
};
/** Shared selection control for the configured Scaffolder fields. */
export function SharedPicker({
  label,
  options,
  value,
  onCommit,
  inputRef,
  multiple,
  disabled,
  loading,
  required,
  customValue = false,
  error,
  help,
  onRetry,
}: SharedPickerProps) {
  const selected = options.find(option => option.id === value) ?? null;
  const selectedLabel = selected?.label ?? value ?? '';
  const [input, setInput] = useState(selectedLabel);
  useEffect(() => setInput(selectedLabel), [value, selectedLabel]);
  const commitCustom = () => {
    if (customValue && !disabled && input.trim() !== selectedLabel)
      onCommit(input.trim() || null);
  };
  return (
    <Grid container direction="column" spacing={1}>
      <Grid item>
        <Autocomplete<PickerOption, boolean, false, boolean>
          options={options}
          multiple={Boolean(multiple)}
          disableCloseOnSelect={Boolean(multiple)}
          value={
            multiple
              ? multiple.ids.flatMap(
                  id => options.find(option => option.id === id) ?? [],
                )
              : (selected ?? (customValue ? value : null))
          }
          inputValue={input}
          onInputChange={(_event, text) => setInput(text)}
          onChange={(_event, option) => {
            if (Array.isArray(option)) {
              multiple?.onCommit(
                option.flatMap(item =>
                  typeof item === 'string' ? [] : [item.id],
                ),
              );
              return;
            }
            const key =
              typeof option === 'string' ? option : (option?.id ?? null);
            setInput(
              typeof option === 'string' ? option : (option?.label ?? ''),
            );
            onCommit(key);
          }}
          getOptionLabel={option =>
            typeof option === 'string' ? option : option.label
          }
          getOptionSelected={(a, b) => a.id === b.id}
          filterOptions={(items, state) =>
            state.inputValue === selectedLabel
              ? items
              : items.filter(item =>
                  item.label
                    .toLowerCase()
                    .includes(state.inputValue.toLowerCase()),
                )
          }
          renderOption={option => (
            <div>
              <Typography>{option.label}</Typography>
              {option.description && (
                <Typography variant="caption" color="textSecondary">
                  {option.description}
                </Typography>
              )}
            </div>
          )}
          freeSolo={customValue}
          disabled={disabled}
          loading={loading}
          onBlur={commitCustom}
          onKeyDown={event => {
            if (
              event.key === 'Enter' &&
              customValue &&
              input.trim() &&
              !options.some(option => option.id === input)
            ) {
              event.preventDefault();
              commitCustom();
            }
          }}
          renderInput={params => (
            <TextField
              {...params}
              inputRef={inputRef}
              label={label}
              InputLabelProps={{ required }}
              inputProps={{ ...params.inputProps, 'aria-required': required }}
              variant="outlined"
              error={Boolean(error)}
              helperText={error || help}
              InputProps={{
                ...params.InputProps,
                endAdornment: (
                  <>
                    {loading && <CircularProgress size={20} />}
                    {params.InputProps.endAdornment}
                  </>
                ),
              }}
            />
          )}
        />
      </Grid>
      {error && onRetry && (
        <Grid item>
          <Button disabled={disabled || loading} onClick={onRetry}>
            Retry {label}
          </Button>
        </Grid>
      )}
    </Grid>
  );
}
