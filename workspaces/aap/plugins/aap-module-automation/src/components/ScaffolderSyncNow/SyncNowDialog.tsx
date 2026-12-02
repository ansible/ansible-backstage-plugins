import { useEffect, useState } from 'react';
import { Button } from '@backstage/ui';
import Checkbox from '@mui/material/Checkbox';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import FormControlLabel from '@mui/material/FormControlLabel';
import { useTheme } from '@mui/material/styles';
import styles from './SyncNow.module.css';
import { formatRelativeTime } from '@ansible/portal-plugin-sdk';

export interface SyncNowDialogOption {
  value: string;
  label: string;
  lastSyncTime: string | null;
}

export interface SyncNowDialogProps {
  open: boolean;
  title?: string;
  options: readonly SyncNowDialogOption[];
  onCancel: () => void;
  onConfirm: (selectedOptions: string[]) => void;
}

/** Dialog for choosing which data sources to synchronize. */
export function SyncNowDialog({
  open,
  title = 'Synchronization options',
  options,
  onCancel,
  onConfirm,
}: Readonly<SyncNowDialogProps>) {
  const theme = useTheme();
  const [selectedOptions, setSelectedOptions] = useState<string[]>([]);

  useEffect(() => {
    if (open) setSelectedOptions([]);
  }, [open]);

  const handleChange = (value: string, checked: boolean) => {
    setSelectedOptions(current => {
      if (checked) {
        return current.includes(value) ? current : [...current, value];
      }
      return current.filter(option => option !== value);
    });
  };

  return (
    <Dialog
      open={open}
      onClose={onCancel}
      aria-labelledby="sync-now-dialog-title"
      PaperProps={{
        style: {
          width: 'min(640px, calc(100vw - 32px))',
          maxWidth: 'calc(100vw - 32px)',
          height: 'auto',
          backgroundColor: theme.palette.background.paper,
          color: theme.palette.text.primary,
        },
      }}
    >
      <DialogTitle id="sync-now-dialog-title">{title}</DialogTitle>
      <DialogContent dividers>
        {options.map(option => (
          <FormControlLabel
            key={option.value}
            style={{ display: 'flex', margin: '0 0 8px' }}
            control={
              <Checkbox
                checked={selectedOptions.includes(option.value)}
                onChange={event =>
                  handleChange(option.value, event.target.checked)
                }
                name={option.value}
                value={option.value}
                sx={{ '&&': { padding: '9px' } }}
              />
            }
            label={
              <span className={styles.option}>
                <span>{option.label}</span>
                <span className={styles.optionTime}>
                  {formatRelativeTime(option.lastSyncTime)}
                </span>
              </span>
            }
          />
        ))}
      </DialogContent>
      <DialogActions>
        <Button variant="secondary" onPress={onCancel}>
          Cancel
        </Button>
        <Button onPress={() => onConfirm(selectedOptions)}>Ok</Button>
      </DialogActions>
    </Dialog>
  );
}
