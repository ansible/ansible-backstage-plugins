import { useState } from 'react';
import { Button as BuiButton, Flex } from '@backstage/ui';
import { RiAddLine } from '@remixicon/react';
import {
  Button,
  Card,
  CardContent,
  CardHeader,
  Grid,
  Typography,
} from '@material-ui/core';
import CloseIcon from '@mui/icons-material/Close';
import {
  ChoiceField,
  updateSelection,
  type Selection,
} from '@ansible/portal-core/configurable-picker';
import type { CollectionDefinition } from './definitions';
import type { CollectionItem } from './types';

const incompleteMessage =
  'Choose a collection and source, or remove this card.';

function isComplete(item: CollectionItem) {
  // Generated defaults can omit source. Clearing a saved source writes ''.
  return (
    !!item?.name?.trim() && (item.source === undefined || !!item.source?.trim())
  );
}

export function validatePortalResourcePicker(
  value: unknown,
  field: { addError(message: string): void },
  { uiSchema }: { uiSchema?: { 'ui:options'?: object } },
) {
  const options = uiSchema?.['ui:options'];
  if (
    !options ||
    !('variant' in options) ||
    options.variant !== 'collections' ||
    !Array.isArray(value)
  )
    return;
  value.forEach((item, index) => {
    if (!isComplete(item)) {
      field.addError(`Collection ${index + 1}. ${incompleteMessage}`);
    }
  });
}

export function CollectionCards({
  definition,
  value,
  onChange,
  disabled,
  errors = [],
}: {
  definition: CollectionDefinition;
  value: CollectionItem[];
  onChange(value: CollectionItem[]): void;
  disabled?: boolean;
  errors?: string[];
}) {
  const [draft, setDraft] = useState<Selection>({});
  const candidate = definition.build(draft);

  function renderFields(
    selection: Selection,
    setSelection: (next: Selection) => void,
    lockName = false,
  ) {
    return (
      <Grid container direction="column" spacing={2}>
        {definition.fields.map(field => (
          <Grid item key={field.id}>
            <ChoiceField
              field={
                lockName && field.id === 'collection'
                  ? { ...field, load: async () => [] }
                  : field
              }
              selection={selection}
              disabled={disabled || (lockName && field.id === 'collection')}
              onChange={choice =>
                setSelection(
                  updateSelection(definition.fields, selection, field, choice),
                )
              }
            />
          </Grid>
        ))}
      </Grid>
    );
  }

  function addCollection() {
    if (!candidate) return;
    const index = value.findIndex(row => row.name === candidate.name);
    const next = [...value];
    if (index < 0) next.push(candidate);
    else next[index] = candidate;
    onChange(next);
    setDraft({});
  }

  return (
    <Grid container direction="column" spacing={2}>
      <Grid item>
        <Typography component="h3" variant="h6">
          {definition.title}
        </Typography>
      </Grid>
      {value.map((record, index) => {
        const title = `Collection ${index + 1}`;
        return (
          <Grid item key={record.name}>
            <Card component="section" variant="outlined" aria-label={title}>
              <CardHeader
                title={title}
                titleTypographyProps={{ component: 'h4', variant: 'subtitle1' }}
                action={
                  <Button
                    aria-label={`Remove ${title}`}
                    disabled={disabled}
                    startIcon={<CloseIcon />}
                    onClick={() =>
                      onChange(value.filter((_, i) => i !== index))
                    }
                  >
                    Remove
                  </Button>
                }
              />
              <CardContent>
                {renderFields(
                  definition.restore(record),
                  selection => {
                    const next = [...value];
                    next[index] = definition.build(selection) ?? {
                      name: record.name,
                      source: '',
                    };
                    onChange(next);
                  },
                  true,
                )}
                {!isComplete(record) && (
                  <Typography color="error" role="alert">
                    {incompleteMessage}
                  </Typography>
                )}
              </CardContent>
            </Card>
          </Grid>
        );
      })}
      <Grid item>
        <Card
          component="section"
          variant="outlined"
          aria-label="Add collection"
        >
          <CardHeader
            title="Add collection"
            titleTypographyProps={{ component: 'h4', variant: 'subtitle1' }}
          />
          <CardContent>{renderFields(draft, setDraft)}</CardContent>
        </Card>
      </Grid>
      <Grid item>
        <Flex direction="column" align="stretch">
          <BuiButton
            type="button"
            variant="primary"
            size="medium"
            iconStart={<RiAddLine aria-hidden />}
            isDisabled={
              disabled ||
              !candidate ||
              value.some(record => !isComplete(record))
            }
            onPress={addCollection}
          >
            Add collection
          </BuiButton>
        </Flex>
      </Grid>
      {errors.length > 0 && (
        <Grid item>
          <Typography color="error" role="alert">
            {errors.join(', ')}
          </Typography>
        </Grid>
      )}
    </Grid>
  );
}
